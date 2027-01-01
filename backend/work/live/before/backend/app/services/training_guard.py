"""Track the lifetime of local FastAPI background training jobs."""

from pathlib import Path
import logging

from filelock import FileLock, Timeout

from app.database.connection import SessionLocal
from app.models.model_training_run import ModelTrainingRun

_RUNS = Path(__file__).resolve().parents[2] / "models" / ".active-runs"
_LOG = logging.getLogger(__name__)


def _finish_interrupted(run_id: int) -> None:
    with SessionLocal() as db:
        db.query(ModelTrainingRun).filter(
            ModelTrainingRun.id == run_id,
            ModelTrainingRun.status.in_(("queued", "running")),
        ).update({
            ModelTrainingRun.status: "failed",
            ModelTrainingRun.error_message: (
                "Training interrupted: the worker exited before saving results. Retry training."
            ),
        }, synchronize_session=False)
        db.commit()


def recover_interrupted_runs() -> None:
    # OS locks survive slow training, but are released automatically on worker exit.
    for marker in _RUNS.glob("*.active"):
        if not marker.stem.isdecimal():
            continue
        try:
            with FileLock(str(marker.with_suffix(".lock")), timeout=0):
                if marker.exists():
                    _finish_interrupted(int(marker.stem))
                    marker.unlink(missing_ok=True)
        except Timeout:
            continue
        except Exception:
            _LOG.exception("Could not recover training run %s", marker.stem)


def schedule_training(tasks, worker, run_id, *args):
    """Acquire before enqueueing, release after the worker commits its result."""
    marker = _RUNS / f"{run_id}.active"
    lock = FileLock(str(marker.with_suffix(".lock")), timeout=0, thread_local=False)
    try:
        _RUNS.mkdir(parents=True, exist_ok=True)
        lock.acquire()
        marker.touch()
    except Timeout:
        raise
    except Exception:
        lock.release()
        _finish_interrupted(run_id)
        raise

    def release():
        try:
            _finish_interrupted(run_id)
            marker.unlink(missing_ok=True)
        finally:
            lock.release()

    def execute():
        try:
            worker(run_id, *args)
        finally:
            release()

    try:
        tasks.add_task(execute)
    except Exception:
        release()
        raise

