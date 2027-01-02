import unittest

from app.cost_model import allocate_cost
from app.services.project_profile import clean_description, project_category, suggestions


class ProfileTests(unittest.TestCase):
    def test_categories_and_stacks(self):
        for kind, category, stack in [
            ("Desktop Software", "Desktop", "C++, MySQL"),
            ("Web Application", "Web", "Vue, Django, PostgreSQL"),
            ("Mobile Application", "Mobile", "Kotlin, SQLite"),
            ("AI Data Pipeline", "AI", "PyTorch"),
            ("SaaS", "SaaS", "Ruby"),
            ("E-commerce", "E-commerce", "PHP"),
            ("Other", "Other", "Rust"),
        ]:
            with self.subTest(kind=kind):
                self.assertEqual(project_category(kind), category)
                result = suggestions(dict(project_type=kind, technology=stack))
                self.assertEqual(result["technologies"], stack.split(", "))

    def test_description(self):
        text = "Use C++ and MySQL in the applicationThe owner logs in.When offline, queue events."
        self.assertEqual(clean_description(text), text.replace("applicationThe", "application. The").replace("in.When", "in. When"))
        info = suggestions(dict(project_type="Desktop Software", description=text))
        self.assertEqual(info["technologies"], ["C++", "MySQL"])
        self.assertNotIn("React", suggestions(dict(project_type="Desktop Software"))["technologies"])

    def test_allocation(self):
        device = allocate_cost(1234.56, "Desktop", "USB hardware integration")
        design = allocate_cost(1234.56, "Web", "Responsive dashboard design")
        self.assertLess(device["ui_ux"], design["ui_ux"])
        self.assertGreater(device["testing"], design["testing"])
        for split in (device, design):
            self.assertAlmostEqual(sum(split.values()), 1234.56)
