// Local employee preview data shared by the team directory and chat.
export const projects = [
  {
    id: 1,
    progress: 68,
    status: "In Progress",
    name: "AI Learning Platform",
    type: "AI / Machine Learning",
    role: "Backend Developer",
    members: [
      {
        name: "Fahad",
        role: "Backend Developer",
        initials: "F",
        current: true,
      },
      {
        name: "Ali Khan",
        role: "Frontend Developer",
        initials: "AK",
      },
      {
        name: "Sara Ahmed",
        role: "UI/UX Designer",
        initials: "SA",
      },
      {
        name: "Usman Tariq",
        role: "QA Engineer",
        initials: "UT",
      },
      {
        name: "Hamza Malik",
        role: "ML Engineer",
        initials: "HM",
      },
    ],
  },
  {
    id: 2,
    progress: 52,
    status: "In Progress",
    name: "E-Commerce Marketplace",
    type: "E-Commerce",
    role: "Backend Developer",
    members: [
      {
        name: "Fahad",
        role: "Backend Developer",
        initials: "F",
        current: true,
      },
      {
        name: "Areeba Khan",
        role: "Frontend Developer",
        initials: "AK",
      },
      {
        name: "Hassan Ali",
        role: "UI/UX Designer",
        initials: "HA",
      },
      {
        name: "Muneeb Shah",
        role: "QA Engineer",
        initials: "MS",
      },
    ],
  },
  {
    id: 3,
    progress: 18,
    status: "Planning",
    name: "Company Management Portal",
    type: "Web Application",
    role: "Backend Developer",
    members: [
      {
        name: "Fahad",
        role: "Backend Developer",
        initials: "F",
        current: true,
      },
      {
        name: "Hamza Malik",
        role: "Frontend Developer",
        initials: "HM",
      },
      {
        name: "Sara Ahmed",
        role: "UI/UX Designer",
        initials: "SA",
      },
      {
        name: "Usman Tariq",
        role: "QA Engineer",
        initials: "UT",
      },
      {
        name: "Bilal Ahmed",
        role: "ML Engineer",
        initials: "BA",
      },
    ],
  },
];

export const conversations = {
  1: {
    admin: [
      {
        id: 1,
        sender: "admin",
        name: "Project Admin",
        text:
          "Hi Fahad, how is the Course Management API coming along?",
        time: "10:18 AM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "The course creation and retrieval endpoints are completed. I am currently working on update and delete operations.",
        time: "10:25 AM",
      },
      {
        id: 3,
        sender: "admin",
        name: "Project Admin",
        text:
          "Good. Please make sure validation and error handling are included before testing.",
        time: "10:31 AM",
      },
      {
        id: 4,
        sender: "employee",
        name: "Fahad",
        text:
          "Sure. I will include validation, proper API errors, and endpoint testing before marking the task complete.",
        time: "10:42 AM",
      },
    ],

    team: [
      {
        id: 1,
        sender: "team",
        name: "Sara Ahmed",
        text:
          "I have shared the latest dashboard design updates with the team.",
        time: "9:18 AM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "Looks good. I will review the API-related screens and check whether the backend fields match the design.",
        time: "9:24 AM",
      },
      {
        id: 3,
        sender: "team",
        name: "Ali Khan",
        text:
          "I will also update the frontend integration once the API endpoints are ready.",
        time: "9:35 AM",
      },
    ],
  },

  2: {
    admin: [
      {
        id: 1,
        sender: "admin",
        name: "Project Admin",
        text:
          "The E-Commerce Marketplace API requirements have been updated.",
        time: "4:10 PM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "I will review the updated requirements and adjust the backend implementation accordingly.",
        time: "4:18 PM",
      },
    ],

    team: [
      {
        id: 1,
        sender: "team",
        name: "Muneeb Shah",
        text:
          "QA has started testing the checkout flow.",
        time: "3:25 PM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "Let me know if any API validation issues appear during testing.",
        time: "3:34 PM",
      },
    ],
  },

  3: {
    admin: [
      {
        id: 1,
        sender: "admin",
        name: "Project Admin",
        text:
          "Architecture discussion is scheduled for tomorrow.",
        time: "11:10 AM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "Understood. I will review the current backend architecture before the discussion.",
        time: "11:20 AM",
      },
    ],

    team: [
      {
        id: 1,
        sender: "team",
        name: "Hamza Malik",
        text:
          "Frontend team is reviewing the new module structure.",
        time: "2:15 PM",
      },
      {
        id: 2,
        sender: "employee",
        name: "Fahad",
        text:
          "I will review the backend module dependencies and share any required changes.",
        time: "2:28 PM",
      },
    ],
  },
};

