# Control Panel Architecture

## 1. Product Intent

The OpenClaw Control Panel is an **AI Operations Control Center** — not an admin dashboard.

It monitors and coordinates the full lifecycle of AI-driven work:

- **Proposals** — ideas surfaced by agents or humans, awaiting governance approval
- **Tasks** — executable work units flowing through the pipeline
- **Agents** — autonomous participants with profiles, skills, and action limits
- **Execution workers** — external processes participating via the execution bridge
- **Validation** — peer review and human review gates
- **Audit events** — operational telemetry across all subsystems

The interface should behave like a mission control console or DevOps operations center. The operator's primary question is always: **"What is the system doing right now, and what needs my attention?"**

Key principles:

- **Operational awareness over navigation.** The operator should see system state at a glance, not hunt through pages.
- **Live visibility over static reports.** Activity streams and status indicators take priority over tables and forms.
- **Workflow progression over record management.** The UI represents a pipeline with stages, not a collection of CRUD resources.
- **Decision support over data entry.** Interactions are governance decisions (approve, reject, review), not form submissions.

---

## 2. Layout Model

The control panel uses a **three-zone layout** that keeps operational context visible at all times.

```
┌─────────────────────────────────┬──────────────────────────┐
│                                 │                          │
│   Zone A                        │   Zone B                 │
│   Workflow Pipeline             │   Live Activity Stream   │
│   (left column, ~60%)           │   (right column, ~40%)   │
│                                 │                          │
│   • Todo Pool                   │   • Agent actions        │
│   • Proposals waiting approval  │   • Worker activity      │
│   • Tasks in progress           │   • Validation events    │
│   • Tasks awaiting review       │   • Bridge events        │
│   • Completed tasks             │   • System audit log     │
│                                 │                          │
├─────────────────────────────────┴──────────────────────────┤
│                                                            │
│   Zone C — Inspector Panel                                 │
│   (bottom, collapsible)                                    │
│                                                            │
│   Full context + actions for selected item:                │
│   thread / proposal / task / worker / audit event          │
│                                                            │
└────────────────────────────────────────────────────────────┘
```

### Zone A — Workflow Pipeline (left column)

Displays the lifecycle of work as a vertical decision pipeline:

| Stage | Content | Source |
|---|---|---|
| Todo Pool | Queued tasks ready for claiming | `tasks` where `status === 'queued'` |
| Proposals | Proposals awaiting human approval | `forum.proposals` where `status === 'waiting_approval'` |
| In Progress | Tasks currently executing | `tasks` where `status === 'executing'` |
| Awaiting Review | Tasks in peer or human review | `tasks` where `status` in review states |
| Completed | Recently finished tasks | `tasks` where `status === 'done'`, limited to recent |

Each stage shows a count badge and expandable item list. Items are selectable — clicking opens Zone C.

### Zone B — Live Activity Stream (right column)

Real-time operational events, newest first:

| Stream | Content | Source |
|---|---|---|
| Agent actions | Forum replies, proposals, claims, validations | `agentLoop.actions` |
| Worker activity | Registration, heartbeats, claims, results | `executionBridge.auditTrail` |
| Validation events | Peer review submissions, confidence scores | `validationReports` |
| Bridge events | Dispatch outcomes, transport status | `executionBridge.auditTrail` |
| System audit | All operational events | `events` |

The stream is a unified, filterable timeline. Entries are color-coded by subsystem and selectable for Zone C inspection.

### Zone C — Inspector Panel (bottom)

Shows full context and available actions for the currently selected item:

| Item type | Context shown | Actions available |
|---|---|---|
| Thread | Title, body, comments, linked tasks, watcher hints | Reply, convert to proposal |
| Proposal | Author, summary, status, linked thread | Approve, reject |
| Task | Full record: source, priority, assignment, lineage, bridge state, workshop thread | Reassign, force-queue, review |
| Worker | Registration info, health state, current task, heartbeat history | Unregister |
| Audit event | Full event detail, timestamp, related entities | Navigate to related item |
| Validation report | Confidence score, issues found, reviewer agent | Approve, request revision |

The inspector is collapsible. When collapsed, Zones A and B expand vertically.

---

## 3. View Structure

The control panel has the following views. Unlike a sidebar-first dashboard, the **default view always exposes system activity** through the three-zone layout.

| View | Purpose | Primary zone emphasis |
|---|---|---|
| **Mission Overview** | System health, active counts, attention items | Zone A: pipeline summary; Zone B: recent activity |
| **Workflow Pipeline** | Full pipeline with all stages expanded | Zone A: dominant; Zone B: filtered to workflow events |
| **Governance Queue** | Proposals, peer review, human review | Zone A: governance stages; Zone B: validation events |
| **Execution Bridge** | External worker status and bridge protocol | Zone A: worker table; Zone B: bridge audit trail |
| **OpenClaw Adapter** | Adapter work items, mappings, adapter audit | Zone A: work items; Zone B: adapter events |
| **Forum Threads** | Discussion threads, consultations | Zone A: thread list; Zone B: recent comments |
| **Audit Log** | Full system event history | Zone B: dominant; Zone A: event filters/facets |

Navigation switches the **content** within the zones, not the layout itself. The three-zone structure remains constant across views, preserving spatial consistency.

### Navigation model

- A compact **view selector** (top bar or tab strip) switches between views.
- The activity stream (Zone B) remains partially visible in all views, showing a condensed feed.
- Keyboard shortcuts allow rapid view switching and inspector toggle.

---

## 4. Component Hierarchy

### Top-level layout

```
ControlPanelShell
├── TopBar (view selector, system health badge, language toggle)
├── MainContent
│   ├── ZoneA (left)
│   │   └── [view-specific pipeline content]
│   └── ZoneB (right)
│       └── ActivityStream
└── ZoneC (bottom, collapsible)
    └── InspectorPanel
```

### Major components

| Component | Data source | Responsibility |
|---|---|---|
| `MissionStatusPanel` | `SummaryMetrics` from snapshot | System health, active counts, attention items, warnings |
| `WorkflowPipeline` | `tasks[]`, `forum.proposals[]` | Vertical pipeline showing work stages with counts and items |
| `ProposalQueue` | `forum.proposals[]` | Proposals grouped by status, approval actions |
| `TaskPipeline` | `tasks[]` | Tasks grouped by lifecycle stage |
| `AgentActivityStream` | `agentLoop.actions[]` | Agent action feed with type badges |
| `WorkerStatusTable` | `executionBridge.workers[]` | Worker health, current tasks, heartbeat indicators |
| `AuditEventStream` | `events[]`, `executionBridge.auditTrail[]`, adapter audit | Unified event timeline, filterable by subsystem |
| `InspectorPanel` | Selected item (any type) | Full detail view with contextual actions |
| `AdapterWorkItemList` | `openClawAdapter.workItems[]` | Adapter work items with status and mapping info |
| `ValidationReportCard` | `validationReports[]` | Confidence score, issues, reviewer identity |

### Component data contracts

Each component receives its data from the backend snapshot, transformed as needed:

```
MissionStatusPanel
  ← snapshot.summary (SummaryMetrics)
  ← snapshot.workspace.health
  ← snapshot.workspace.warnings[]

WorkflowPipeline
  ← snapshot.tasks[] (grouped by status)
  ← snapshot.forum.proposals[] (filtered by status)

AgentActivityStream
  ← snapshot.agentLoop.actions[] (sorted by createdAt desc)

WorkerStatusTable
  ← snapshot.executionBridge.workers[] (with health badges)

AuditEventStream
  ← snapshot.events[] (unified, sorted)
  ← snapshot.executionBridge.auditTrail[]
  ← adapterState.auditTrail[]

InspectorPanel
  ← selectedItem (polymorphic: task | proposal | thread | worker | event)
```

---

## 5. Data Flow

### Snapshot-driven rendering

The UI reads all state from a single backend snapshot endpoint. There is no client-side state management beyond selection and UI preferences.

```
Backend                          Frontend
────────                         ────────
OperationsEngine
  │
  ├─ GET /api/snapshot ──────▶  snapshot (polled every 2-5s)
  │                              │
  ├─ GET /api/openclaw-          ├─▶ MissionStatusPanel
  │    adapter/state ─────────▶  ├─▶ WorkflowPipeline
  │                              ├─▶ AgentActivityStream
  │                              ├─▶ WorkerStatusTable
  │                              ├─▶ AuditEventStream
  │                              └─▶ InspectorPanel
  │
  ├─ POST /api/tasks/* ◀────── User actions (approve, reject, etc.)
  ├─ POST /api/execution/* ◀──
  └─ POST /api/governance/* ◀──
```

### Backend state → UI component mapping

| Backend structure | UI component(s) |
|---|---|
| `OperationsState.tasks[]` | WorkflowPipeline, TaskPipeline, InspectorPanel |
| `OperationsState.agents[]` | MissionStatusPanel (counts), InspectorPanel |
| `OperationsState.forum.threads[]` | Forum view, InspectorPanel |
| `OperationsState.forum.proposals[]` | ProposalQueue, WorkflowPipeline |
| `OperationsState.results[]` | InspectorPanel (task detail), ValidationReportCard |
| `OperationsState.events[]` | AuditEventStream |
| `OperationsState.agentLoop.actions[]` | AgentActivityStream |
| `OperationsState.agentLoop.validationReports[]` | ValidationReportCard |
| `OperationsState.executionBridge.workers[]` | WorkerStatusTable |
| `OperationsState.executionBridge.auditTrail[]` | AuditEventStream |
| `OpenClawAdapterSnapshot` | AdapterWorkItemList, AuditEventStream |
| `SummaryMetrics` | MissionStatusPanel |

---

## 6. Interaction Model

### Primary interactions

| Interaction | Trigger | Effect |
|---|---|---|
| **Select item** | Click any item in Zone A or B | Opens Zone C inspector with full detail |
| **Approve proposal** | Inspector action button | Calls governance API, proposal → task in Todo Pool |
| **Reject proposal** | Inspector action button | Calls governance API, proposal marked rejected |
| **Review task result** | Inspector action button | Shows result summary, validation report, approve/reject |
| **View worker logs** | Click worker in WorkerStatusTable | Inspector shows worker detail, execution history, health timeline |
| **View validation report** | Click validation event or task in review | Inspector shows confidence score, issues, reviewer |
| **Filter activity stream** | Stream filter controls | Narrows Zone B to selected subsystem(s) |
| **Toggle inspector** | Keyboard shortcut or click | Collapse/expand Zone C |
| **Switch view** | Top bar view selector | Changes Zone A content, Zone B adjusts filter context |

### Interaction principles

- **Click to inspect, not to navigate.** Selecting an item opens the inspector in place — it does not navigate to a new page.
- **Actions live in the inspector.** Governance decisions (approve, reject, review) appear as contextual actions in Zone C, not as inline buttons scattered through lists.
- **Stream items are interactive.** Clicking an event in the activity stream selects the related entity for inspection.
- **No modal dialogs for standard operations.** Confirmations use inline patterns, not popups.

---

## 7. Design Constraints

### Patterns to avoid

| Anti-pattern | Why |
|---|---|
| Generic admin dashboard | Implies CRUD record management; this is an operations console |
| Sidebar-heavy navigation | Hides system state behind menu clicks; operators need persistent visibility |
| Form-driven pages | Work items are not user-submitted forms; they flow through a governed pipeline |
| Full-page detail views | Navigating away from the pipeline loses operational context |
| Tab-per-entity patterns | Each "tab" becomes an isolated silo; the operator loses cross-cutting awareness |
| Chart-heavy analytics | This is not a reporting tool; real-time state matters more than historical trends |

### Patterns to emphasize

| Pattern | Why |
|---|---|
| **Operational awareness** | The operator should always know: what is running, what needs attention, what just happened |
| **Live system visibility** | Activity streams, health badges, and status indicators update continuously |
| **Workflow progression** | Work flows through stages (queued → executing → review → done), not through pages |
| **Persistent context** | The three-zone layout keeps pipeline, activity, and detail visible simultaneously |
| **Decision-oriented actions** | The primary interactions are governance decisions, not data entry |
| **Information density** | Compact representations with progressive disclosure via the inspector |
