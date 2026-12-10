# SVN ERP — School Management System

SVN ERP is a web-based school management system for **Saraswati Vidya Niketan**. It is being developed as a third-year academic project at **CMR Institute of Technology** by **Ayush Ranjan** and **Harsh Kumar**.

The application brings administrative, academic, and family-facing workflows into one role-aware system. It covers student and teacher records, attendance, examinations, fee management, homework, timetables, transport, and school notices.

> This README describes the implementation found in this repository. Features that need external production configuration are identified as such; this project has not been represented as professionally security-audited.

## Table of Contents

- [Project Overview](#project-overview)
- [User Roles and Portals](#user-roles-and-portals)
- [Implemented Features](#implemented-features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Local Installation](#local-installation)
- [Environment Variables](#environment-variables)
- [Database Setup and Migrations](#database-setup-and-migrations)
- [Deployment](#deployment)
- [Security](#security)
- [Development Guidelines](#development-guidelines)
- [Testing and Validation](#testing-and-validation)
- [Current Project Status](#current-project-status)
- [Future Improvements](#future-improvements)
- [Contributors](#contributors)
- [License and Academic Disclaimer](#license-and-academic-disclaimer)

## Project Overview

SVN ERP is intended to reduce manual school record keeping by providing a shared system for daily school operations. Its main goals are to:

- Centralize school and academic records.
- Provide distinct access for administrators, teachers, students, and parents.
- Support digital workflows for attendance, examinations, fees, homework, and timetables.
- Keep access to school information scoped to authenticated users and their roles.
- Give students and parents read-only views of relevant academic and fee information.

The application uses one Next.js frontend and one Supabase backend. Role checks in the application and database policies determine which records and actions are available to each user.

## User Roles and Portals

### Admin Portal

The Admin portal provides student and teacher record management, class and section workflows, teacher assignments, account linking, attendance, examination configuration and marks, reports and report cards, fee management, homework oversight, timetable management, transport administration, and notices. It also includes fee collection reporting and guardian reminder management.

There is no standalone academic-year or subject-management route in the current frontend. Academic years and subjects are selected and used by the implemented enrollment, assignment, timetable, examination, and fee workflows.

### Teacher Portal

The Teacher portal presents the signed-in teacher's dashboard, assigned class and subject work, attendance tools, homework management, examination and marks workflows, timetable, and teacher-relevant notices. Teacher access is scoped through the linked teacher profile and existing assignment and authorization rules.

### Student Portal

The Student portal shows the linked student's profile, attendance, timetable, homework, published examination results, fee information, transport information, and notices. Portal records are presented for viewing; the portal does not provide student homework submissions or completion tracking.

### Parent Portal

The Parent portal supports accounts linked to one or more children. A parent can select a linked child and view that child's profile, attendance, timetable, homework, published results, fee balances and payment history, transport information, and parent-relevant notices. The selected child determines the data shown in the dashboard.

## Implemented Features

| Category | Current implementation |
| --- | --- |
| Authentication and authorization | Supabase Auth email/password sign-in and sign-out; role-aware routing for Admin, Teacher, Student, and Parent; protected server-rendered pages and role checks. |
| Student management | Admin student listing, registration, details, and editing; student records are associated with enrollments and academic years. |
| Teacher management | Admin teacher listing, registration, details, editing, and teacher account linking. |
| Classes, sections, and subjects | Admin class and section views and workflows; subjects are used by assignments, timetables, homework, and examination configuration. There is no standalone subject CRUD page. |
| Academic years | Academic-year records scope enrollments and academic workflows. A standalone academic-year administration screen was not found in the current routes. |
| Attendance | Admin and assigned-teacher attendance workflows and attendance history/reporting; student and parent attendance summaries are read-only. |
| Examinations and marks | Admin examination setup, subject configuration, marks, result publication, and examination reports; teachers have assigned examination and marks workflows. |
| Report cards and academic reports | Examination reports and printable student report cards are implemented. |
| Fee management | Fee structures and assignments, collection, discounts, reversals, balances, receipts, reports, reminders, and consent workflows are present. Student and Parent portals expose read-only balance and payment history. |
| Homework | Teachers can manage homework within their permitted assignments; Admin can oversee assignments; Student and Parent portals show homework but do not implement submission or completion tracking. |
| Timetables | Admin timetable management and teacher, student, and parent timetable views are implemented. |
| Transport | An MVP transport module provides Admin route management and student route assignments; the portals show the assigned route and driver information. |
| Notices and announcements | Admin notice management and published, audience-targeted notices for Teacher, Student, and Parent portals are implemented. |
| Scheduled fee reminders | A Vercel cron configuration targets the fee-reminder API route. Actual scheduled SMS delivery requires production secrets, an approved MSG91 template, consent data, and deployment configuration. Development mock delivery is not production SMS delivery. |

## Technology Stack

| Technology | Use in this project |
| --- | --- |
| Next.js 16.3.6 App Router | Pages, layouts, server-rendered portal loaders, API route, and production frontend. |
| React 19.2.8 | User interface components. |
| TypeScript | Application types and static checking. |
| Supabase Auth | User sign-in and authenticated sessions. |
| Supabase PostgreSQL | Persistent school records and database functions. `supabase/config.jsonc` configures PostgreSQL major version 17 for local Supabase development. |
| `@supabase/ssr` | Supabase clients that integrate browser and server sessions with Next.js cookies. |
| `@supabase/supabase-js` | Supabase Data API, RPC, and server-side Auth Admin operations. |
| PostgreSQL RLS and RPCs | Database-level record authorization and selected protected operations. |
| Tailwind CSS 4 | Utility styling, integrated through the Tailwind PostCSS plugin. |
| ESLint 9 | Linting with the Next.js ESLint configuration. |

No separate icon, chart, or component library is listed in `frontend/package.json`; the frontend uses its own components and inline SVG icons.

## Architecture

```mermaid
flowchart LR
    U[Admin, Teacher, Student, Parent] --> APP[Next.js App Router]
    APP --> PROXY[Session refresh and auth routing]
    APP --> GUARD[Server-side role checks]
    PROXY <--> AUTH[Supabase Auth]
    APP --> SSR[Cookie-aware Supabase server client]
    SSR <--> AUTH
    SSR --> DB[(Supabase PostgreSQL)]
    DB --> RLS[Row Level Security]
    DB --> RPC[Scoped database RPC functions]
    APP -. Narrow server-only operations .-> ADMIN[Supabase Auth Admin API / service client]
    ADMIN --> AUTH
    CRON[Vercel scheduled request] --> API[Fee reminder API route]
    API --> DB
    API --> SMS[MSG91, when configured]
```

The four portals share the same Next.js application and Supabase project. The application resolves the signed-in user's profile role and protects role-specific pages. Supabase Auth establishes identity; cookie-aware Supabase clients make authenticated requests to PostgreSQL, where RLS and scoped functions enforce database access. A server-only service client is used for specific privileged operations such as Auth user verification and scheduled fee processing; its service-role key must remain private. The repository has no Supabase Edge Functions directory, and no Supabase Storage workflow was found in the application routes.

## Project Structure

```text
SVN ERP/
├── frontend/
│   ├── app/                 # App Router pages, role portals, API route, and actions
│   ├── components/          # Shared navigation, notices, and UI components
│   ├── lib/                 # Auth, Supabase clients, fee, exam, and portal helpers
│   ├── public/              # Static assets
│   ├── package.json         # Frontend scripts and dependencies
│   ├── package-lock.json    # npm dependency lockfile
│   ├── next.config.ts       # Next.js configuration
│   ├── proxy.ts             # Supabase session refresh and sign-in routing
│   └── vercel.json          # Scheduled fee-reminder route configuration
├── supabase/
│   ├── migrations/          # Checked-in timestamped SQL migrations
│   └── config.jsonc         # Supabase local-development configuration
├── BACKEND_DATABASE_AUDIT.md
├── PHASE6_READONLY_AUDIT.sql
├── SVN_ERP_SQL_Queries.txt  # Historical SQL archive and applied-change notes
└── changes.md               # Project change log
```

The main portal routes are `/admin`, `/teacher`, `/student`, and `/parent`. Supporting Admin routes are under `/admin`; the Teacher attendance, homework, timetable, and examinations routes are under `/teacher`. Student and Parent dashboard sections are rendered within their respective portal pages. The scheduled endpoint is `/api/fees/reminders/run`.

## Prerequisites

- Git.
- Node.js **20.9 or later**, as required by Next.js 16 ([Next.js installation requirements](https://nextjs.org/docs/app/getting-started/installation)).
- npm (the repository contains `frontend/package-lock.json`).
- A Supabase project with the SVN ERP database schema and migrations configured for the environment.
- An editor such as Visual Studio Code.

## Local Installation

1. Clone the repository:

   ```bash
   git clone <your-repository-url>
   cd <cloned-repository>/frontend
   ```

2. Install the locked dependencies:

   ```bash
   npm ci
   ```

3. Create `frontend/.env.local` and set at least the Supabase URL and publishable key. See [Environment Variables](#environment-variables). Do not copy production secrets into source control.

4. Start the Next.js development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) and sign in with an account provisioned for one of the supported roles. The app does not provide a general public registration page.

Other available frontend scripts are `npm run build` and `npm run start`. Run them from `frontend/`.

## Environment Variables

The variable names below are referenced by the current frontend source. Set values in the deployment environment or local `frontend/.env.local`; placeholders are illustrative only.

| Variable | Purpose | Required |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL used by browser and server clients. | Yes, for the application. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used by browser and server clients. | Yes, for the application. This is the public client key, not the service-role key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase client for limited privileged operations, including Auth user checks and the scheduled reminder job. | Required for those operations; never expose to browser code. |
| `FEE_REMINDER_CRON_SECRET` | Bearer secret used to authorize the scheduled fee-reminder endpoint. | Required to run the scheduled endpoint. The route also accepts `CRON_SECRET` as a fallback name. |
| `CRON_SECRET` | Alternative name for the fee-reminder cron bearer secret. | Optional if `FEE_REMINDER_CRON_SECRET` is set. |
| `FEE_SMS_PROVIDER` | Selects `mock` (development only) or `msg91` for fee reminders. | Required for reminder sending. Mock mode is rejected in production. |
| `MSG91_AUTH_KEY` | Server-side MSG91 credential. | Required when `FEE_SMS_PROVIDER=msg91`. |
| `MSG91_FEE_TEMPLATE_ID` | Approved MSG91 template identifier. | Required when using MSG91. |
| `SMS_PAYMENT_INSTRUCTIONS` | Payment instructions included in fee reminder messages. | Required when using MSG91. |
| `MSG91_TIMEOUT_MS` | MSG91 request timeout; the implementation defaults to 10,000 ms and bounds the configured value. | Optional. |
| `MSG91_STATUS_LOG_LIMIT` | Maximum requested status-log range for MSG91 delivery status checks; defaults to 10,000. | Optional. |
| `NODE_ENV` | Next.js runtime mode; the reminder UI and SMS provider use it to prevent mock SMS in production. It is supplied by the framework. | No manual value required. |

Example local file (replace placeholders with credentials from your own Supabase project):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

Add server-only variables only when enabling the related account-linking or reminder workflow. Do not prefix secrets with `NEXT_PUBLIC_` and do not commit `.env.local`.

## Database Setup and Migrations

The Supabase configuration is in `supabase/config.jsonc`; timestamped SQL migrations are in `supabase/migrations/`. The current directory contains six checked-in migrations covering portal-specific functions, the Phase 12 transport and Phase 13 notices work, and a homework subject-policy planning fix. The checked-in migrations are **not a verified complete bootstrap for an empty database**.

`SVN_ERP_SQL_Queries.txt` is a historical SQL archive that records statements and changes from multiple phases. Some archived statements may already exist in a target database, and the archive is not a substitute for checking migration history. Do not execute the entire archive against an existing database.

The local Supabase configuration refers to `supabase/seed.sql`, but that seed file is not present in the repository. Local database initialization from a blank state has not been verified.

Before applying a database change:

1. Confirm the target Supabase project and its current schema and migration history.
2. Review the specific migration and its dependencies against that target.
3. Back up important data and use the project's approved migration workflow.
4. Verify the applied migration and resulting objects in the target database.
5. Record the exact applied SQL and update the project change log.

RLS policies restrict rows available to authenticated roles. RPC functions are used for selected operations that require scoped checks or more efficient protected reads. Do not disable RLS or grant broad table access to resolve application errors.

## Deployment

The repository is structured for GitHub source control, a Vercel-hosted Next.js frontend, and Supabase for Auth and PostgreSQL. A deployment has not been asserted by this README.

1. Push the repository to a Git provider such as GitHub.
2. Import the repository into Vercel and set the project root directory to `frontend/`.
3. Add the required production environment variables from [Environment Variables](#environment-variables). Keep service and SMS credentials server-side.
4. Set the production site URL and allowed authentication redirect URLs in the Supabase Auth configuration for the deployed domain.
5. Deploy the frontend and verify sign-in, role routing, and permissions for all four portals.
6. If enabling scheduled fee reminders, configure the cron secret and MSG91 values, approved template, sender configuration, and required guardian consent. `frontend/vercel.json` configures a daily request to `/api/fees/reminders/run` at `18:35` UTC; verify the schedule and endpoint behavior in the target Vercel environment.

## Security

- Authentication is handled by Supabase Auth; role-specific routes use server-side role checks.
- PostgreSQL RLS policies provide database-level access control in addition to the frontend role checks.
- Server actions validate and authorize mutations before invoking database operations.
- Selected database RPCs perform scoped checks for protected reads and operations.
- Student and Parent account links associate authenticated profiles with the permitted records.
- Supabase service-role and MSG91 keys are used only in server-side code and must not be exposed to client bundles or committed files.
- Cron requests require a configured bearer secret; MSG91 mock delivery is disabled in production.

These describe implemented security mechanisms, not the result of an independent penetration test or professional security audit.

## Development Guidelines

- Make frontend changes under `frontend/` and keep components modular and typed.
- Preserve role checks and the existing database authorization model.
- Put database schema changes in reviewed Supabase migrations; check target migration history before applying them.
- Record exact SQL changes in `SVN_ERP_SQL_Queries.txt` and briefly summarize development work in `changes.md`.
- Validate the affected portal and permissions for each role after a change.
- Keep secrets in local or deployment environment configuration, never in committed code.

## Testing and Validation

From `frontend/`, the available project checks include:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

No automated unit or end-to-end test suite was found in the repository during inspection. These commands provide lint, type, and production-build validation; they do not replace authenticated workflow testing. Before a release, manually test the relevant Admin, Teacher, Student, and Parent workflows and verify that each role can access only its intended records.

## Current Project Status

### Implemented in the current frontend

The Admin, Teacher, Student, and Parent portals and the modules in the [Implemented Features](#implemented-features) table have corresponding routes and code paths. Transport and Notices are implemented as core MVP features, not as a full transport-planning or communications suite.

### Implemented with configuration or scope limits

- Academic years are consumed by workflows, but no dedicated academic-year management page is present.
- Subject records are used by academic workflows, but no standalone subject-management page is present.
- Student and Parent homework views have no submission or completion tracking.
- Scheduled SMS delivery depends on server credentials, a configured MSG91 provider, approved messaging setup, consent, and the deployed scheduler.
- The checked-in migrations do not establish that an empty Supabase database can be initialized from this repository alone.

### Skipped project phases

Per the project scope decisions, Phase 11 (Library) and Phase 14 (Staff/HR) were skipped. They are not presented as implemented modules.

### Planned modules

No additional scheduled modules could be confirmed from the checked-in routes and project notes. Items under [Future Improvements](#future-improvements) are suggestions, not approved or scheduled project work.

## Future Improvements

Possible future scope, not current functionality, includes:

- More administrative analytics and trend reporting.
- Additional report exports and scheduled summaries.
- Further automation for notices and reminders.
- Additional integrations based on school requirements.
- Continued query and portal performance optimization.

## Contributors

- **Ayush Ranjan**
- **Harsh Kumar**
- **CMR Institute of Technology**

## License and Academic Disclaimer

No license has currently been specified in this repository. Do not assume permission to redistribute or reuse the source until a license is added.

SVN ERP is an academic project developed for Saraswati Vidya Niketan as part of third-year project work at CMR Institute of Technology. Production use requires environment-specific Supabase, access-policy, messaging, and deployment configuration.
