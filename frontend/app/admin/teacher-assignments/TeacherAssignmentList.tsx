"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Assignment = {
  id: number;
  teacherName: string;
  employeeId: string;
  subjectName: string;
  className: string;
  sectionName: string;
  academicYear: string;
};

type Props = {
  assignments: Assignment[];
};

export default function TeacherAssignmentList({ assignments }: Props) {
  const [search, setSearch] = useState("");

  const filteredAssignments = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) {
      return assignments;
    }

    return assignments.filter((assignment) =>
      [
        assignment.teacherName,
        assignment.employeeId,
        assignment.subjectName,
        assignment.className,
        assignment.sectionName,
        assignment.academicYear,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [assignments, search]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teacher, subject, class..."
          aria-label="Search teacher assignments"
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-500 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {filteredAssignments.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-medium text-gray-900">
              No teacher assignments found.
            </p>

            <p className="mt-1 text-sm text-gray-500">
              Add an assignment to get started.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[760px] text-left text-sm text-gray-700">
              <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Teacher</th>

                  <th scope="col" className="px-4 py-3 font-semibold">Subject</th>

                  <th scope="col" className="px-4 py-3 font-semibold">Class</th>

                  <th scope="col" className="px-4 py-3 font-semibold">Section</th>

                  <th scope="col" className="px-4 py-3 font-semibold">
                    Academic Year
                  </th>

                  <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredAssignments.map((assignment) => (
                  <tr key={assignment.id} className="hover:bg-blue-50/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-gray-900">
                        {assignment.teacherName}
                      </div>

                      <div className="text-xs text-gray-500">
                        {assignment.employeeId}
                      </div>
                    </td>

                    <td className="px-4 py-3 text-gray-700">
                      {assignment.subjectName}
                    </td>

                    <td className="px-4 py-3 text-gray-700">
                      {assignment.className}
                    </td>

                    <td className="px-4 py-3 text-gray-700">
                      {assignment.sectionName}
                    </td>

                    <td className="px-4 py-3 text-gray-700">
                      {assignment.academicYear}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/teacher-assignments/${assignment.id}/edit`}
                        className="rounded px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
