"""Run from backend with python -m unittest discover -s tests -p test_workspace_estimation.py."""
import unittest
from unittest.mock import patch
from app.services.estimate_planning import EstimateResult, project_result, schedule, completed_indices
from app.risk_model import requirement_clarity
from app.services.ml_models_service import predict_effort_and_scope


def example(ai=False, deadline=None, members=()):
    inputs = dict(features=12 if ai else 5, team=4 if ai else 2,
                  deadline=deadline or (25 if ai else 20),
                  project_type="AI Data Pipeline" if ai else "Web Application",
                  description=("Ingest invoices via ERP webhooks. Normalize transactions. Require RBAC and audit logs."
                               if ai else "Inventory tracking with barcode lookup, stock alerts and CSV import/export."))
    result = dict(hours=22.96 if ai else 6.68, cost_category="AI" if ai else "Web",
                  scope="Large" if ai else "Medium", cost={"total_cost_pkr":132146.02 if ai else 89549.22})
    return inputs, project_result(inputs, result, members)


class EstimationTests(unittest.TestCase):
    def test_small_web(self):
        _, result = example()
        EstimateResult.model_validate(result)
        self.assertEqual((result["raw_hours"],result["hours"],result["person_days"],result["estimated_days"]),
                         (6.68,33.4,4.175,3))
        self.assertFalse(result["schedule_pressure"])
        self.assertTrue(result["tentative"])
        self.assertIn("unassigned", result["schedule_flags"])
        self.assertEqual(result["cost_category"], "Web")
        self.assertTrue(result["review_risks"] and result["recommendations"])

    def test_large_ai_and_idempotent_read(self):
        inputs, result = example(True)
        self.assertEqual((result["hours"],result["person_days"],result["estimated_days"],result["available_days"]),
                         (275.52,34.44,9,25))
        self.assertEqual(result["cost"]["total_cost_pkr"],132146.02)
        self.assertEqual(result["cost_category"],"AI")
        self.assertGreater(result["risk"]["risk_score"], example()[1]["risk"]["risk_score"])
        self.assertEqual(result, project_result(inputs, result))
        self.assertTrue(any("complexity" in r for r in result["review_risks"]))

    def test_pressure(self):
        _, tight = example(True, 3)
        self.assertTrue(tight["schedule_pressure"])
        self.assertIn("over_deadline", tight["schedule_flags"])
        self.assertGreater(tight["risk"]["risk_score"],example(True)[1]["risk"]["risk_score"])
        self.assertTrue(any("Schedule" in s for s in tight["review_risks"]))
        self.assertIn("tight", schedule(9,8,1,10)["schedule_flags"])

    def test_assignment_and_missing_roles(self):
        team=[dict(role=role,weekly_hours=40) for role in ("Engineer","ML Engineer","QA","Developer")]
        _, full=example(True,members=team)
        self.assertFalse(full["tentative"])
        self.assertEqual(full["capacity_hours_per_day"],32)
        self.assertEqual(full["missing_roles"],[])
        _, partial=example(True,members=[dict(role="Developer",weekly_hours=20)])
        self.assertEqual(partial["estimated_days"],69)
        self.assertIn("role_gap",partial["schedule_flags"])
        self.assertGreater(partial["risk"]["risk_score"],full["risk"]["risk_score"])
        _, blocked=example(True,members=[dict(role="Developer",weekly_hours=0)])
        self.assertIsNone(blocked["days"])
        self.assertTrue(blocked["schedule_pressure"])
        self.assertIn("no_capacity",blocked["schedule_flags"])

    def test_signals_not_length(self):
        brief="Admins with RBAC import CSV via API and must reject duplicates."
        self.assertEqual(requirement_clarity(brief,5)["score"],0)
        self.assertGreater(requirement_clarity("generic " * 100,5)["score"],0)
        self.assertLess(requirement_clarity("Inventory",5)["score"],requirement_clarity("Inventory",None)["score"])

    def test_invalid_predictions_not_clamped(self):
        for bad in [0, -1, float("nan")]:
            with self.assertRaises(ValueError):
                schedule(bad,2,2,5)
        with patch("app.services.ml_models_service._load_artifact",return_value=None):
            with self.assertRaises(RuntimeError):
                predict_effort_and_scope("Inventory management", 5)

    def test_changed_actions_do_not_inherit_checkmarks(self):
        _, result=example()
        from types import SimpleNamespace
        record=SimpleNamespace(result={"risk":{"mitigations":["Obsolete"]}},completed=[0])
        self.assertEqual(completed_indices(record,result),[])

if __name__=="__main__":
    unittest.main()
