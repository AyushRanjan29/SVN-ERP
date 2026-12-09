import RoleShell from "@/components/RoleShell";

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return <RoleShell role="parent">{children}</RoleShell>;
}
