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
    def test_staffing(self):
        _, web=example()
        self.assertEqual([r["role"] for r in web["team_plan"]],["Frontend developer","Backend developer","QA engineer"])
        self.assertEqual(web["minimum_team"],1)
        self.assertEqual(web["recommended_team"],3)
        inputs,ai=example(True,deadline=1)
        self.assertIn("ML engineer",ai["required_roles"])
        self.assertEqual(sum(r["count"] for r in ai["team_plan"]),ai["recommended_team"])
        self.assertGreaterEqual(ai["recommended_team"],ai["minimum_team"])
        inputs["project_type"]="Web / Backend API"
        self.assertNotIn("Frontend developer",project_result(inputs,ai)["required_roles"])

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
        self.assertEqual(result["original_quote_pkr"],132146.02)
        self.assertEqual(result["cost"]["pricing_hours"],275.52)
        self.assertEqual(result["cost_category"],"AI")
        self.assertGreater(result["risk"]["risk_score"], example()[1]["risk"]["risk_score"])
        self.assertEqual(result, project_result(inputs, result))
        self.assertTrue(any("complexity" in r for r in result["review_risks"]))

    def test_individual_tasks_are_summed_once(self):
        inputs,r=example()
        r["effort"]={"task_estimates":[{"task":"Research","hours":2.25},{"task":"Build","hours":4.75}]}
        current=project_result(inputs,r)
        self.assertEqual(current["estimated_hours"],7)
        self.assertEqual(current["pricing_hours"],7)
        self.assertEqual(current["task_count"],2)
        self.assertEqual(project_result(inputs,current),current)

    def test_planning_inputs(self):
        plan = schedule(22.96, 12, 4, 12, utilization_pct=75, reserve_pct=20)
        self.assertEqual(plan["estimated_days"], 14)
        self.assertEqual(plan["capacity_hours_per_day"], 24)
        self.assertIn("over_deadline", plan["schedule_flags"])
        self.assertEqual(schedule(2, 7, 1, 8, tasks=12)["estimated_hours"], 24)
        with self.assertRaises(ValueError):
            schedule(2, 7, 1, 8, utilization_pct=0)

    def test_exact_allocation(self):
        from app.cost_model import allocate_cost
        from decimal import Decimal
        for cents in range(1, 201):
            self.assertEqual(sum(Decimal(str(v)) for v in allocate_cost(cents/100).values()), Decimal(cents)/100)

    def test_model_coverage(self):
        from app.cost_model import predict_project_cost
        from unittest.mock import Mock
        pipe=Mock()
        pipe.predict.return_value=[100000]
        with patch("app.cost_model.ARTIFACT_PATH") as path, patch("app.cost_model._pricing_model",
            return_value=({"pipeline":pipe},{"Mobile":[20, 80]},"v1")), patch.dict("os.environ",{"PLANWISE_COST_MODEL_WEIGHT":"0.5"}):
            path.exists.return_value=True
            for h in (19,81):
                r=predict_project_cost(h,"Small","Mobile")
                self.assertEqual(r["pricing_basis"],"rates_only")
                self.assertIsNone(r["model_prediction_pkr"])
                self.assertIsNone(r["model_sha256"])
                self.assertEqual(r["total_cost_pkr"],r["rate_pkr"]*h)
            pipe.predict.assert_not_called()
            result=predict_project_cost(20,"Small","Mobile")
            self.assertEqual(result["model_weight"],0.5)
            self.assertEqual(result["model_prediction_pkr"],100000)
            self.assertEqual(result["model_sha256"],"v1")
            pipe.predict.assert_called_once()

    def test_cross_category(self):
        from app.risk_model import calculate_weighted_risk
        for tech, text, expected in [
            ("Mobile Application", "offline sync", "network loss"),
            ("SaaS", "tenant login", "tenant isolation"),
            ("AI Data Pipeline", "ML detection", "drift"),
            ("E-Commerce", "checkout", "stock"),
            ("Desktop Software", "bank webhook", "idempotency"),
            ("Web Application", "RBAC", "least privilege")]:
            risk=calculate_weighted_risk(complexity="Medium",features_count=6,tech_type=tech,
                deadline_days=10,estimated_days=6,description=text)
            self.assertIn(expected, " ".join(risk["mitigations"]))

    def test_training_data_integrity(self):
        import pandas as pd
        from app.services.josse_model_training_service import _normalize_loaded_frame, _grouped_split
        with self.assertRaises(ValueError):
            _normalize_loaded_frame(pd.DataFrame({"text":["A","B"],"hours":[1,2]}),"unverified")
        data = pd.DataFrame({"project_group":["A","A","B","B","C","C"],
                             "text":["Login"," login ","LOGIN","Search","Export","Sync"],
                             "hours":[1,1,1,2,3,4]})
        train,test=_grouped_split(_normalize_loaded_frame(data,"verified"),.3)
        self.assertFalse(set(train.project_group) & set(test.project_group))
        self.assertFalse(set(train.corpus.str.casefold()) & set(test.corpus.str.casefold()))
        data["text"]="same"
        with self.assertRaises(ValueError):
            _grouped_split(_normalize_loaded_frame(data,"duplicate"),.3)

    def test_no_synthetic_inference_training(self):
        from app.risk_model import predict_risk
        with patch("app.risk_model._payload_to_full_frame",return_value=None), patch("app.risk_model.MODEL_PATH") as path, patch("app.risk_model.train_risk_model") as train:
            path.exists.return_value=False
            self.assertEqual(predict_risk({})["model_engine"],"rules_only")
            train.assert_not_called()

    def test_candidate_gate(self):
        from app.services.josse_model_training_service import check_release, fit_grouped
        import numpy as np
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from sklearn.dummy import DummyRegressor
        import joblib
        x=np.eye(9)
        y=np.ones(9)
        groups=np.repeat(["a","b","c"],3)
        candidate=fit_grouped(x,y,groups)
        self.assertTrue((candidate.predict(x)>0).all())
        with TemporaryDirectory() as root:
            path=Path(root)/"current.joblib"
            joblib.dump({"model":DummyRegressor().fit(x,y)},path)
            before=path.read_bytes()
            with self.assertRaises(ValueError):
                check_release(path,x,y,y+2)
            self.assertEqual(before,path.read_bytes())

    def test_pressure(self):
        _, tight = example(True, 3)
        self.assertTrue(tight["schedule_pressure"])
        self.assertIn("over_deadline", tight["schedule_flags"])
        self.assertGreater(tight["risk"]["risk_score"],example(True)[1]["risk"]["risk_score"])
        self.assertTrue(any("Schedule" in s for s in tight["review_risks"]))
        self.assertIn("tight", schedule(9,8,1,10)["schedule_flags"])

    def test_assignment_and_missing_roles(self):
        team=[dict(role=role,weekly_hours=40) for role in ("Data Engineer","ML Engineer","QA","Backend Developer")]
        _, full=example(True,members=team)
        self.assertIn("Data engineer",full["required_roles"])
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
