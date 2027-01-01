import { createContext, useContext } from "react";

const base = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
export const tokenKey = "planwise_employee_token";
export const EmployeeContext = createContext(null);
export const useEmployee = () => useContext(EmployeeContext);

export function sessionToken() {
  return sessionStorage.getItem(tokenKey) || localStorage.getItem(tokenKey);
}

export function remember(token, persistent) {
  localStorage.removeItem(tokenKey);
  sessionStorage.removeItem(tokenKey);
  if (token) (persistent ? localStorage : sessionStorage).setItem(tokenKey, token);
}

export function logout(expired = false) {
  remember(null);
  location.replace("/employee/login" + (expired ? "?expired=1" : ""));
}

export async function employeeApi(path, method = "GET", data, signal) {
  const token = sessionToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(base + "/api/employee" + path, {
    method, headers, body: JSON.stringify(data), signal, cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token && token === sessionToken() && path !== "/login") logout(true);
    const detail = result?.detail;
    throw new Error(Array.isArray(detail) ? detail.map(error => error.msg).join(". ") :
      detail || "Unable to complete the request.");
  }
  return result;
}

export function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
}

export function displayDate(value) {
  if (!value) return "Not scheduled";
  return new Date(value.length === 10 ? value + "T12:00:00" : value)
    .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function label(value) {
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

export function projectView(project) {
  const tasks = project.tasks.map(task => ({
    ...task, status: label(task.status), priority: label(task.priority),
    done: ["completed", "done"].includes(task.status.toLowerCase()),
  }));
  const deadlines = tasks.map(t => t.deadline).filter(Boolean).sort();
  return {
    ...project, tasks, status: label(project.status), teamSize: project.members.length,
    members: project.members.map(m => ({ ...m, initials: initials(m.name) })),
    priority: ["Critical", "High", "Medium", "Low"].find(priority =>
      tasks.some(task => !task.done && task.priority === priority)) || "Not set",
    deadline: deadlines.at(-1),
    progress: tasks.length ? Math.round(100 * tasks.filter(t => t.done).length / tasks.length) : null,
  };
}
