import { useEmployee } from "./employeeApi";
import { useState } from "react";
import { ArrowUpRight, BriefcaseBusiness, FolderKanban, MessageSquare, Users, UsersRound } from "lucide-react";
import { CollaborationHeader, CollaborationStats, ProjectSearch } from "./Collaboration";
import "./EmployeeTeam.css";

export default function EmployeeTeam() {
  const { projects } = useEmployee();
  const members = projects.flatMap(project => project.members);
  const people = new Set(members.map(member => member.id));
  const roles = [...new Set(members.map(member => member.role))];
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [projectId, setProjectId] = useState(() => {
    const id = new URLSearchParams(location.search).get("project");
    return projects.some(project => String(project.id) === id) ? id : "";
  });
  const query = search.trim().toLowerCase();
  const groups = projects
    .filter(project => !projectId || String(project.id) === projectId)
    .map(project => ({
      ...project,
      matches: project.members.filter(member =>
        (!role || member.role === role) &&
        `${project.name} ${member.name} ${member.role}`.toLowerCase().includes(query)
      ),
    }))
    .filter(project => project.matches.length);

  return (
    <div className="ed-page et-directory">
      <CollaborationHeader icon={Users} count={people.size} unit="People" title="My Team"
        action={<a href={`/employee/messages?project=${projectId || groups[0]?.id || ""}&channel=team`}>
          Team messages <MessageSquare size={16} />
        </a>}>
        Find teammates by project, name or role.
      </CollaborationHeader>
      <CollaborationStats items={[
        ["Project teams", projects.length, FolderKanban, "wine"],
        ["Teammates", members.length ? people.size - 1 : 0, UsersRound, "indigo"],
        ["Roles", roles.length, BriefcaseBusiness, "gold"],
        ["My teams", projects.filter(p => p.members.some(m => m.current)).length, Users, "teal"],
      ]} />
      <div className="et-tools">
        <h2>Team directory</h2>
        <ProjectSearch value={search} onChange={setSearch} label="Search names or roles" />
        <select aria-label="Project" value={projectId} onChange={e => setProjectId(e.target.value)}>
          <option value="">All projects</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <select aria-label="Role" value={role} onChange={e => setRole(e.target.value)}>
          <option value="">All roles</option>
          {roles.map(item => <option key={item}>{item}</option>)}
        </select>
      </div>
      {!groups.length && <div className="ed-card ed-heading">{projects.length ? "No matching teammates." : "No teams assigned yet."}
        <button className="ecoll-action" onClick={() => { setRole(""); setSearch(""); setProjectId(""); }}>Clear filters</button>
      </div>}
      {groups.map(project => (
        <section className="ed-card et-group" key={project.id}>
          <div className="ed-heading">
            <div>
              <h2>{project.name}</h2>
              <p>{project.type} · {project.members.length} members</p>
            </div>
            <div className="et-links">
              <a href={"/employee/projects/" + project.id}>View project <ArrowUpRight size={16} /></a>
              <a className="ecoll-action" href={`/employee/messages?project=${project.id}&channel=team`}>
                <MessageSquare size={16} /> Team chat
              </a>
            </div>
          </div>
          <div className="et-members">
            {project.matches.map(member => (
              <div key={member.id} className="et-person">
                <b>{member.initials}</b>
                <div>
                  <strong>{member.name}{member.current && <em>You</em>}</strong>
                  <span>{member.role}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
