import sqlite3
from pathlib import Path

DATABASE_PATH = (
    Path(__file__).resolve().parent
    / "datasets"
    / "josse_original"
    / "josse"
    / "JOSSE_18092020.sqlite3"
)

print("Database:", DATABASE_PATH)
print("Exists:", DATABASE_PATH.exists())

if not DATABASE_PATH.exists():
    raise FileNotFoundError(DATABASE_PATH)

print("Size:", DATABASE_PATH.stat().st_size, "bytes")

connection = sqlite3.connect(
    f"file:{DATABASE_PATH.resolve().as_posix()}?mode=ro",
    uri=True,
)

try:
    cursor = connection.cursor()

    print("\nQUICK CHECK:")
    print(cursor.execute("PRAGMA quick_check").fetchall())

    print("\nINTEGRITY CHECK:")
    print(cursor.execute("PRAGMA integrity_check").fetchall())

    print("\nCASE TABLE COUNT:")
    print(
        cursor.execute(
            'SELECT COUNT(*) FROM "case"'
        ).fetchone()
    )

finally:
    connection.close()