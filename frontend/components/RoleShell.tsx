"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import LogoutButton from "@/components/LogoutButton";

type Role = "admin" | "teacher" | "student" | "parent";

const navigation: Record<Role, { title: string; items: { label: string; href: string; icon: string }[] }[]> = {
  admin: [
    { title: "OVERVIEW", items: [{ label: "Dashboard", href: "/admin", icon: "▦" }] },
    { title: "PEOPLE", items: [{ label: "Students", href: "/admin/students", icon: "♙" }, { label: "Teachers", href: "/admin/teachers", icon: "♧" }, { label: "Classes & Sections", href: "/admin/classes", icon: "▤" }, { label: "Account Links", href: "/admin/account-links", icon: "↔" }] },
    { title: "ACADEMICS", items: [{ label: "Teacher Assignments", href: "/admin/teacher-assignments", icon: "⌁" }, { label: "Timetable", href: "/admin/timetable", icon: "▦" }, { label: "Attendance", href: "/admin/attendance", icon: "✓" }, { label: "Homework", href: "/admin/homework", icon: "▧" }, { label: "Examinations", href: "/admin/examinations", icon: "▤" }] },
    { title: "OPERATIONS", items: [{ label: "Fees", href: "/admin/fees", icon: "₹" }, { label: "Transport", href: "/admin/transport", icon: "⌖" }, { label: "Notices", href: "/admin/notices", icon: "◉" }] },
  ],
  teacher: [
    { title: "WORKSPACE", items: [{ label: "Dashboard", href: "/teacher", icon: "▦" }, { label: "Attendance", href: "/teacher/attendance", icon: "✓" }, { label: "Timetable", href: "/teacher/timetable", icon: "▦" }, { label: "Homework", href: "/teacher/homework", icon: "▧" }, { label: "Examinations", href: "/teacher/examinations", icon: "▤" }] },
  ],
  student: [
    { title: "OVERVIEW", items: [{ label: "Dashboard", href: "/student", icon: "portal-dashboard" }] },
    { title: "ACADEMICS", items: [{ label: "Attendance", href: "/student#attendance", icon: "portal-attendance" }, { label: "Timetable", href: "/student#timetable", icon: "portal-calendar" }, { label: "Homework", href: "/student#homework", icon: "portal-homework" }, { label: "Examinations & Results", href: "/student#results", icon: "portal-results" }] },
    { title: "SCHOOL LIFE", items: [{ label: "Transport", href: "/student#transport", icon: "portal-transport" }, { label: "Notices", href: "/student#notices", icon: "portal-notices" }] },
    { title: "ACCOUNT", items: [{ label: "My Profile", href: "/student#profile", icon: "portal-profile" }] },
  ],
  parent: [
    { title: "OVERVIEW", items: [{ label: "Dashboard", href: "/parent", icon: "portal-dashboard" }] },
    { title: "CHILD'S ACADEMICS", items: [{ label: "Attendance", href: "/parent#attendance", icon: "portal-attendance" }, { label: "Timetable", href: "/parent#timetable", icon: "portal-calendar" }, { label: "Homework", href: "/parent#homework", icon: "portal-homework" }, { label: "Examinations & Results", href: "/parent#results", icon: "portal-results" }] },
    { title: "FINANCES", items: [{ label: "Fees & Payment History", href: "/parent#fees", icon: "portal-fees" }] },
    { title: "SCHOOL LIFE", items: [{ label: "Transport", href: "/parent#transport", icon: "portal-transport" }, { label: "Notices", href: "/parent#notices", icon: "portal-notices" }] },
  ],
};

const roleNames: Record<Role, string> = { admin: "Administrator", teacher: "Teacher", student: "Student", parent: "Parent" };

export default function RoleShell({ role, children }: { role: Role; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  useEffect(() => {
    const syncLocation = () => {
      setActiveHash(window.location.hash.slice(1));
      setSelectedStudentId(role === "parent" ? new URLSearchParams(window.location.search).get("studentId") : null);
    };
    syncLocation();
    window.addEventListener("hashchange", syncLocation);
    window.addEventListener("popstate", syncLocation);
    return () => {
      window.removeEventListener("hashchange", syncLocation);
      window.removeEventListener("popstate", syncLocation);
    };
  }, [pathname, role]);
  const items = navigation[role].flatMap((group) => group.items);
  const sectionItem = items.find((item) => item.href.includes("#") && item.href.split("#")[1] === activeHash && item.href.split("#")[0] === pathname);
  const routeItem = items.find((item) => item.href.split("#")[0] === pathname && !item.href.includes("#"));
  const title = sectionItem?.label ?? routeItem?.label ?? items.find((item) => item.href.split("#")[0] === pathname)?.label ?? "Dashboard";

  function itemHref(href: string) {
    const [path, hash] = href.split("#");
    const childQuery = role === "parent" && selectedStudentId ? `?studentId=${encodeURIComponent(selectedStudentId)}` : "";
    return `${path}${childQuery}${hash ? `#${hash}` : ""}`;
  }

  return (
    <div className={`role-shell role-shell--${role}`}>
      {open && <button className="shell-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className={`shell-sidebar ${open ? "is-open" : ""}`}>
        <Link href={`/${role}`} className="shell-brand" onClick={() => setOpen(false)}>
          <span className="shell-brand-mark">S</span><span><strong>SVN ERP</strong><small>School Management</small></span>
        </Link>
        <div className="shell-role-label">{roleNames[role]} portal</div>
        <nav aria-label={`${roleNames[role]} navigation`} className="shell-navigation">
          {navigation[role].map((group) => <div className="shell-nav-group" key={group.title}>
            <p>{group.title}</p>
            {group.items.map((item) => {
              const [itemPath, itemHash] = item.href.split("#");
              const active = itemHash ? pathname === itemPath && activeHash === itemHash : pathname === itemPath || (itemPath !== `/${role}` && pathname.startsWith(itemPath));
              return <Link key={item.href} href={itemHref(item.href)} onClick={() => setOpen(false)} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                <span className="shell-nav-icon" aria-hidden="true"><SidebarIcon icon={item.icon} /></span><span>{item.label}</span>
              </Link>;
            })}
          </div>)}
        </nav>
        <div className="shell-sidebar-foot"><span className="shell-status-dot" />{role === "student" ? "Student learning space" : role === "parent" ? "Family portal" : "School workspace"}</div>
      </aside>
      <div className="shell-main">
        <header className="shell-topbar">
          <button className="shell-menu-button" onClick={() => setOpen(true)} aria-label="Open navigation"><span>☰</span></button>
          <div className="shell-breadcrumb"><span>SVN ERP</span><span>/</span><strong>{title}</strong></div>
          <div className="shell-topbar-actions"><div className="shell-topbar-role"><span className="shell-user-mark">{roleNames[role].slice(0, 1)}</span><span>{roleNames[role]}</span></div><LogoutButton /></div>
        </header>
        <div className="shell-content">{children}</div>
      </div>
    </div>
  );
}

function SidebarIcon({ icon }: { icon: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<string, React.ReactNode> = {
    "portal-dashboard": <><rect x="3" y="3" width="7" height="7" rx="1.2" /><rect x="14" y="3" width="7" height="7" rx="1.2" /><rect x="3" y="14" width="7" height="7" rx="1.2" /><rect x="14" y="14" width="7" height="7" rx="1.2" /></>,
    "portal-attendance": <><path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8l-5-5h-2" /><path d="M14 3v5h5M7 14l3 3 7-7" /></>,
    "portal-calendar": <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 14h2M14 14h2M8 17h2" /></>,
    "portal-homework": <><path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M15 3v5h5M9 13h6M9 17h6" /></>,
    "portal-results": <><path d="M12 3 14.7 8.5 21 9.4l-4.5 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L3 9.4l6.3-.9L12 3Z" /><path d="M9.5 11.5h5M12 9v5" /></>,
    "portal-fees": <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 10h18M7 15h4M16 15h1M7 3v4M17 3v4" /></>,
    "portal-transport": <><path d="M5 17H3V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v11H8" /><path d="M18 9h2l2 3v5h-2M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" /><path d="M5 8h10" /></>,
    "portal-notices": <><path d="M4 14V9a2 2 0 0 1 2-2h3l8-4v17l-8-4H6a2 2 0 0 1-2-2ZM9 16l2 5h4l-3-6M20 9a4 4 0 0 1 0 5" /></>,
    "portal-profile": <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  };
  if (!icon.startsWith("portal-")) return <>{icon}</>;
  return <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" {...common}>{paths[icon]}</svg>;
}
