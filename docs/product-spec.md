# Universal Design & Engineering Platform

## Product Vision, Functional Specification, Technical Architecture, and Implementation Roadmap

**Document type:** Product Requirements Document (PRD) + Technical
Design Brief\
**Status:** Initial foundation / agent implementation brief\
**Delivery strategy:** Website-first, architecture designed for later
desktop and other clients\
**Working name:** Universal Design & Engineering Platform (UDEP)\
**Version:** 0.1\
**Date:** 1 January 2027

------------------------------------------------------------------------

# 1. Executive Summary

Build a browser-based, interactive design and engineering platform that
lets people create, edit, inspect, document, visualise, and---in
supported domains---simulate physical objects and environments.

The intended scope is broad: buildings, homes, interiors,
infrastructure, vehicles, aircraft, spacecraft concepts, mechanical
assemblies, industrial equipment, tools, consumer products,
electrical/electronic layouts, and other engineered or designed
artefacts.

This is not a request to build every specialist CAD, BIM, CAE,
rendering, and manufacturing feature in the first release. The product
must be built as a **modular platform with a shared project model and
extensible geometry/documentation core**. Deliver a useful, reliable
first product, then add specialist studios in stages.

The first release is a **website**. Users should be able to access the
application in a modern desktop browser, create and manage projects,
work in an interactive 2D/3D environment, manipulate objects, save work,
and export useful outputs. The architecture must avoid unnecessary
coupling to browser-only assumptions so that a desktop client can be
introduced later.

The central product principle is:

> One connected project, multiple ways to design it, and linked outputs
> from concept model to technical documentation.

A 3D object, its dimensions, components, materials, views, drawings, and
project metadata should be connected wherever technically feasible. A
supported change to the model should update dependent views and drawings
rather than leaving users to maintain unrelated copies.

------------------------------------------------------------------------

# 2. Product Vision and Principles

## 2.1 Vision

Create a versatile, professional-grade design environment that combines
accessible interactive modelling with a path toward advanced engineering
workflows.

Users should be able to move through a workflow such as:

1.  Start a project from a blank canvas, template, or imported file.
2.  Choose a discipline or a general-purpose workspace.
3.  Create geometry using direct tools, numerical inputs, or guided
    commands.
4.  Organise the project into objects, components, assemblies, layers,
    and systems.
5.  Inspect the design in 2D and 3D.
6.  Add dimensions, annotations, materials, and properties.
7.  Generate drawings and documentation from the model.
8.  Run supported analysis or simulations.
9.  Review, revise, version, and share the project.
10. Export to suitable industry formats.

## 2.2 Product principles

-   **Website-first:** The initial product must run in a browser and
    must not require installation.
-   **Interactive by default:** Users should directly manipulate models
    and receive immediate visual feedback.
-   **Model-centric:** Drawings, views, assemblies, and documentation
    should derive from a coherent project model when possible.
-   **Modular:** Discipline-specific tools must be modules, not separate
    disconnected applications.
-   **Progressive capability:** Start with dependable core modelling and
    documentation; add advanced engineering tools only when their
    accuracy and validation can be supported.
-   **Interoperable:** Use open and widely supported file formats
    wherever practical.
-   **Editable output:** Prefer native editable project data and
    exchange formats over static screenshots.
-   **Transparent engineering:** Clearly distinguish visual estimates,
    preliminary analysis, and validated engineering results.
-   **Recoverable work:** Autosave, version history, undo/redo, and
    robust project recovery are essential.
-   **Accessible workflow:** Provide discoverable tools, keyboard
    shortcuts, clear units, helpful errors, and beginner-friendly
    guidance without limiting expert workflows.
-   **Secure collaboration:** Projects and assets must have explicit
    access controls.
-   **Performance-aware:** Heavy geometry and simulation work should be
    asynchronous or handled by dedicated compute services.

## 2.3 Non-goals for the first release

Do not attempt to deliver all of the following in the initial MVP:

-   A complete replacement for every professional CAD/BIM/CAE
    application.
-   Certified structural, aerospace, automotive, or safety-critical
    engineering calculations.
-   Full manufacturing execution, machine control, or direct production
    workflows.
-   Complete compatibility with every proprietary format.
-   Real-time multi-user editing of every geometry operation.
-   A general-purpose physics engine for all possible machines and
    systems.
-   Automatic generation of build-ready or flight-ready designs without
    qualified review.

These may become future areas of development, but must not be
represented as completed capabilities prematurely.

------------------------------------------------------------------------

# 3. Target Users and Use Cases

## 3.1 User groups

1.  **Learners and hobbyists:** Need approachable modelling, templates,
    guided tools, and simple exports.
2.  **Architectural designers:** Need floor plans, building geometry,
    elevations, sections, room data, and documentation.
3.  **Mechanical/product designers:** Need precise solids, parts,
    assemblies, dimensions, and exchange formats.
4.  **Vehicle and aerospace concept designers:** Need complex forms,
    component organisation, visualisation, and later specialist
    analysis.
5.  **Industrial and infrastructure planners:** Need equipment
    placement, facility layouts, systems, and coordination.
6.  **Engineering teams:** Need versioning, review, comments, project
    permissions, and consistent deliverables.
7.  **Educators and institutions:** Need reusable templates, example
    projects, and controlled collaboration.

## 3.2 Representative workflows

### A. Building design

-   Create a building project.
-   Set units, site information, levels, and grid.
-   Draw or place walls, slabs, openings, doors, and windows.
-   Create rooms and assign properties.
-   Inspect the building in 3D.
-   Generate floor plans, elevations, sections, schedules, and PDF/DXF
    outputs.
-   Add architectural systems in later releases.

### B. Mechanical part and assembly

-   Create a part using sketch and solid features.
-   Enter exact dimensions.
-   Add features such as holes, fillets, chamfers, and patterns.
-   Save the part to a component library.
-   Place multiple parts in an assembly.
-   Apply constraints and inspect fit.
-   Generate an exploded view and dimensioned drawings.
-   Export supported STEP/STL formats.

### C. Vehicle concept

-   Create a vehicle project and coordinate system.
-   Build exterior surfaces and primary component groups.
-   Add wheels, cabin, chassis concept, and interior objects.
-   Inspect proportions and packaging.
-   Create component views and presentation renders.
-   Add validated specialist analysis only in later phases.

### D. Aircraft concept

-   Create a conceptual aircraft model.
-   Organise fuselage, wing, tail, cabin, and other high-level
    components.
-   Inspect geometry and configuration.
-   Produce visualisations and non-certifying conceptual drawings.
-   Any later aerodynamic, structural, or flight-related engineering
    capability must be specialist, validated, and clearly labelled.

### E. Product and tool design

-   Create a product using parametric dimensions.
-   Assign materials and finishes.
-   Add components and assembly relationships.
-   Generate drawings, renderings, and manufacturing-oriented exports
    where supported.

------------------------------------------------------------------------

# 4. Product Scope and Studios

The platform should present specialist workspaces as **Studios**. Each
Studio uses the common project, geometry, selection, measurement,
drawing, material, and export infrastructure while providing
discipline-specific tools and templates.

## 4.1 Core Modelling Studio

The first and most important shared module.

Capabilities: - 2D sketching and drafting. - 3D primitive creation. -
Solid and surface manipulation, subject to geometry engine support. -
Object transforms: move, rotate, scale. - Snapping, alignment, grids,
axes, and guides. - Numeric dimensions and property editing. - Object
hierarchy and grouping. - Layers, visibility, locking, and naming. -
Selection, multi-selection, isolate, hide, and show. - Undo/redo and
operation history. - Camera controls and standard views. - Measurement
tools. - Save, reopen, duplicate, and import/export project data.

## 4.2 Architecture & Construction Studio

Planned capabilities: - Site and project coordinates. - Levels/storeys
and grids. - Walls, floors, roofs, ceilings, doors, windows, stairs, and
openings. - Rooms/spaces and room properties. - Floor plans, elevations,
sections, and schedules. - Basic material assignment. - Building
component libraries. - Area and length schedules. - IFC-oriented BIM
interoperability in a later phase. - Coordination views and clash review
in later phases.

Do not claim code compliance. Building regulations vary by jurisdiction
and require qualified professional review.

## 4.3 Mechanical Engineering Studio

Planned capabilities: - Sketch-based part creation. - Parametric feature
history. - Solid and surface modelling. - Holes, fillets, chamfers,
patterns, and boolean operations. - Part properties and material
metadata. - Assembly trees. - Component placement and constraints. -
Exploded views. - Interference and clearance checks where reliable. -
Drawing generation. - STEP and STL exchange.

## 4.4 Automotive Design Studio

Planned capabilities: - Vehicle project templates. - Body and surface
concept modelling. - Component grouping. - Chassis and cabin packaging
concepts. - Wheel and suspension visual layouts. - Interior and exterior
visualisation. - Assembly and documentation links. - Specialist
engineering analysis only after separate validation.

## 4.5 Aerospace & Space Systems Studio

Planned capabilities: - Aircraft and spacecraft concept templates. -
Fuselage, wing, tail, cabin, and subsystem grouping. - Surface and solid
modelling. - Layout and packaging views. - Technical drawing
generation. - Preliminary analysis integrations only when the solver,
assumptions, and limitations are documented and validated.

The platform must not imply that conceptual output is airworthy,
certified, or suitable for manufacture without qualified engineering
review.

## 4.6 Product & Industrial Design Studio

Planned capabilities: - Consumer products and equipment. - Enclosures,
furniture, fixtures, and tools. - Surface and solid modelling. -
Materials, finishes, and appearances. - Assembly structures. -
Render-ready scenes. - Dimensioned product drawings.

## 4.7 Electrical & Electronics Studio

Planned capabilities: - Electrical schematic canvas. - Symbol and
component libraries. - Wires, connectors, labels, and net
relationships. - PCB layout integration as a later module. - Electrical
installation diagrams. - Exportable schematic documentation.

Do not initially build a custom circuit simulator unless there is a
clear requirement. Integrate a suitable established engine if feasible.

## 4.8 Industrial & Infrastructure Studio

Planned capabilities: - Facility and plant layouts. - Equipment
placement. - Piping and routing concepts. - Structural and utility
coordination. - Space planning. - Equipment schedules. - System diagrams
and documentation.

## 4.9 Simulation & Analysis Studio

This is a framework for integrations, not a promise that all solvers
exist in the MVP.

Potential analysis families: - Structural and finite-element analysis. -
Thermal analysis. - Fluid-flow analysis. - Motion and mechanism
simulation. - Electrical simulation. - Lighting and energy analysis.

Requirements: - Show solver name and version. - Record assumptions,
units, boundary conditions, and input model revision. - Display warnings
and convergence/status information. - Separate results from source
geometry. - Make failed or incomplete runs visible. - Never present
unvalidated outputs as certified engineering conclusions.

## 4.10 Blueprint & Documentation Studio

Capabilities: - Drawing sheets and page templates. - Orthographic
views. - Isometric views. - Sections and detail views. - Dimensioning
and tolerances where supported. - Leaders, notes, labels, symbols, and
title blocks. - Scale and unit management. - Parts lists and bills of
materials. - Revision tables. - PDF, SVG, and DXF output as
appropriate. - Model-to-drawing associations where supported.

## 4.11 Visualisation Studio

Capabilities: - Real-time viewport rendering. - Materials and
textures. - Lighting and environment settings. - Camera placement. -
Presentation scenes. - Image rendering. - Interactive model
inspection. - Exploded and sectional presentation. - Later: animation
and walkthrough experiences.

## 4.12 AI Design Assistant

The assistant must be an explicit, permissioned layer over project
operations.

Potential capabilities: - Explain tools and workflows. - Turn
natural-language requests into proposed modelling operations. - Generate
a starting geometry from structured parameters. - Suggest project
organisation. - Help create annotations and documentation. - Explain
warnings and validation results. - Propose alternative layouts or
configurations. - Search component libraries.

Safety and correctness: - AI-generated geometry must be editable and
inspectable. - Show a preview or proposed change before destructive
operations. - Require confirmation for consequential or bulk changes. -
Keep a record of AI operations. - Support undo. - Never invent
engineering validation or certifications. - Show when a result is
approximate or generated from assumptions. - Do not silently overwrite a
user's work.

------------------------------------------------------------------------

# 5. Interactivity Requirements

Interactivity is a core product requirement, not a later visual
enhancement.

## 5.1 Viewport interaction

The 2D/3D viewport should support: - Orbit/rotate. - Pan. - Zoom. - Fit
all / frame selection. - Standard orthographic views: top, bottom,
front, back, left, right. - Perspective and orthographic camera modes. -
Selection by click and selection window where appropriate. -
Multi-selection. - Context menus. - Hover highlighting. - Object
isolation. - Visibility toggles. - Section/cutaway display where
supported. - Grid and axis toggles.

Use clear interaction hints and allow keyboard shortcuts to be
customised later.

## 5.2 Object manipulation

Selected objects should expose appropriate controls: - Translation
gizmo. - Rotation gizmo. - Scale gizmo where appropriate. - Numeric
transform fields. - Snap and alignment controls. - Coordinate input. -
Property editing. - Duplicate and delete. - Group and ungroup.

Do not allow invalid operations to silently corrupt project data.
Validate operation inputs and provide understandable feedback.

## 5.3 Parametric and linked updates

Where a feature or component has defined dependencies: - Editing a
parameter should recompute dependent geometry. - Dependent drawings and
schedules should be marked dirty and regenerated. - Broken references
should be surfaced clearly. - The user should be able to inspect the
dependency or feature history. - Recompute failures must preserve the
last valid state where technically possible.

## 5.4 2D/3D association

Where a drawing view is generated from a 3D model: - The view should
retain a reference to the source model and camera/projection settings. -
Model changes should mark the drawing view as needing update. - The user
should be able to update the view and inspect differences. - Manual
annotations should be preserved whenever possible.

## 5.5 Responsive interaction

The first priority is a desktop browser experience because precision
modelling requires screen space and pointer accuracy. The website must
still: - Adapt to smaller screens for project browsing and review. -
Offer touch-friendly navigation for model viewing. - Avoid presenting
complex precision editing as fully supported on phones until it is
genuinely usable. - Provide an explicit compatibility message for
unsupported devices or browsers.

------------------------------------------------------------------------

# 6. User Experience and Main Application Layout

## 6.1 Primary navigation

Suggested main navigation: - Dashboard - Projects - Templates -
Component Library - Studios - Shared With Me - Learning / Help - Account
and Settings

## 6.2 Dashboard

The dashboard should show: - Create project. - Recent projects. - Pinned
projects. - Templates. - Shared projects. - Recent activity. - Storage
usage. - Product announcements or learning content.

## 6.3 Project workspace layout

Recommended desktop layout:

**Top bar** - Product logo and project name. - Save/sync status. -
Undo/redo. - Current Studio. - View mode. - Share. - Export. - Account
menu.

**Left sidebar** - Project tree. - Layers. - Components. - Assembly
hierarchy. - Views and sheets. - Assets.

**Centre** - Interactive 2D/3D viewport or drawing sheet.

**Right sidebar** - Properties. - Transform. - Dimensions. - Material. -
Constraints. - Object metadata.

**Bottom panel** - Console or operation feedback. - Warnings. -
Simulation job status. - Measurement readout. - History or timeline.

Panels should be collapsible and resizable. The workspace should
remember a user's panel arrangement per account or project.

## 6.4 Interaction patterns

-   Use clear icons with tooltips and text labels where ambiguity is
    possible.
-   Provide command search / tool search.
-   Provide contextual tool options after a tool is selected.
-   Show units consistently.
-   Use non-blocking notifications for routine success.
-   Use clear confirmation dialogs for destructive operations.
-   Provide accessible keyboard navigation for menus and forms.
-   Do not rely on colour alone to communicate errors or state.

------------------------------------------------------------------------

# 7. Technical Architecture

## 7.1 Architecture goals

-   Separate frontend, domain logic, geometry processing, persistence,
    and compute jobs.
-   Keep a stable project data model independent of the UI framework.
-   Isolate geometry-engine integrations behind interfaces.
-   Keep long-running jobs out of normal web request lifecycles.
-   Support future desktop clients using the same APIs and project
    format.
-   Provide observability, tests, and migrations from the start.

## 7.2 Suggested stack

### Frontend

-   TypeScript.
-   React.
-   Next.js for routing, application shell, and web delivery.
-   Three.js for the initial interactive 3D viewport.
-   A suitable 2D canvas/SVG approach for drafting, selected after a
    small technical spike.
-   State management using a clear, typed store (for example Zustand or
    Redux Toolkit).
-   A component system with accessible controls.

### Geometry and CAD

Evaluate Open CASCADE Technology (OCCT) for robust CAD geometry and
B-rep operations. The browser viewport may use Three.js for rendering,
but the product must not assume that Three.js alone is a full parametric
CAD kernel.

Recommended separation: - **Viewport renderer:** draws geometry and
handles camera/selection interaction. - **Geometry service/kernel:**
creates and evaluates precise geometry. - **Project model:** stores
objects, parameters, relationships, and metadata. - **Tessellation
pipeline:** converts precise geometry into display meshes. - **Drawing
engine:** creates projections and technical documentation from supported
geometry.

Investigate OCCT licensing, deployment constraints, WASM options, and
server-side integration before committing. Record the decision in an
architecture decision record (ADR).

### Backend

-   Python with FastAPI for geometry orchestration, project services,
    and future solver integrations.
-   Node.js may be used for supporting services or frontend-adjacent
    APIs, but avoid duplicating business logic across two backends
    without a clear reason.
-   REST APIs initially; consider WebSocket or server-sent events for
    progress and collaborative updates.
-   Background workers for geometry-heavy and simulation jobs.

### Data

-   PostgreSQL for users, projects, permissions, metadata, revisions,
    and job records.
-   Object storage for project files, attachments, generated exports,
    textures, and render outputs.
-   Redis or equivalent for job queues and ephemeral coordination if
    required.
-   Search/indexing can be introduced when component libraries and
    project discovery need it.

### Hosting

-   Vercel is suitable for hosting the Next.js website and suitable
    lightweight API routes.
-   Do not assume Vercel functions are suitable for persistent,
    CPU-intensive CAD or simulation workloads.
-   Host geometry workers, file processing, and simulation workloads on
    dedicated compute infrastructure or managed job services.
-   Use a storage provider with signed URLs and private object access.
-   Keep secrets on the server; never ship service credentials to the
    browser.

### Future desktop client

Keep the application core API-driven and the project format portable. A
future desktop shell could use Tauri or another suitable framework. Do
not build the desktop client during the website MVP.

## 7.3 High-level service boundaries

1.  **Identity service:** authentication, sessions, account settings.
2.  **Project service:** project metadata, ownership, permissions,
    revisions.
3.  **Asset service:** upload, download, storage, thumbnails, generated
    files.
4.  **Geometry service:** geometry operations and tessellation.
5.  **Drawing service:** projection generation and drawing exports.
6.  **Render service:** image and presentation rendering.
7.  **Job service:** background tasks, progress, cancellation, retries.
8.  **AI orchestration service:** tool calling and permissioned project
    operations.
9.  **Collaboration service:** comments, sharing, presence, and later
    live collaboration.
10. **Audit service:** security-relevant events and project operation
    records.

These can initially be implemented as a well-structured modular
monolith. Do not split into microservices merely for fashion. Extract
services when scale, isolation, or deployment needs justify it.

------------------------------------------------------------------------

# 8. Project Data Model

The platform needs a versioned, documented project schema.

## 8.1 Core entities

-   User
-   Organisation / Team
-   Project
-   ProjectRevision
-   Document
-   Scene
-   Object
-   Component
-   Assembly
-   Sketch
-   Feature
-   Parameter
-   Constraint
-   Material
-   Layer
-   Camera / View
-   DrawingSheet
-   DrawingView
-   Annotation
-   Asset
-   Export
-   SimulationJob
-   SimulationResult
-   Comment
-   Permission
-   AuditEvent

## 8.2 Object properties

An object should support, where applicable: - Stable ID. - Name. - Type
/ category. - Parent and child relationships. - Transform. - Visibility
and lock state. - Layer. - Geometry reference. - Material reference. -
Parameters. - Metadata. - Source feature or operation. - Revision
information.

## 8.3 Units

-   Support metric and imperial units.
-   Store canonical internal values consistently.
-   Store display units and precision preferences separately.
-   Make unit conversion explicit and tested.
-   Never silently mix incompatible units.
-   Display units in input fields and documentation.

## 8.4 Native project format

Create a versioned native project format, for example `.udep` (working
extension only).

The format should: - Be documented. - Include a schema version. -
Support migration. - Store project metadata and structured model data. -
Reference or package associated assets safely. - Avoid depending on
transient browser state. - Support integrity checks. - Be designed for
incremental save and recovery.

Do not simply store a screenshot or a large opaque browser scene as the
only source of truth.

------------------------------------------------------------------------

# 9. File Import and Export Strategy

## 9.1 Initial target formats

Prioritise a manageable set:

  Format       Initial role                                   Priority
  ------------ ---------------------------------------------- ------------------------
  JSON         Native structured project data / interchange   MVP
  GLB / glTF   3D visualisation import/export                 MVP
  STL          Mesh export                                    MVP or early follow-up
  SVG          2D vector export                               MVP
  PDF          Drawing/document export                        MVP
  DXF          2D CAD interchange                             Early follow-up
  STEP         Precise 3D CAD interchange                     Later core milestone
  OBJ          Mesh interchange                               Early follow-up
  IFC          BIM interchange                                Architecture milestone
  3MF          3D printing                                    Later
  IGES         CAD interchange                                Later
  DWG          Proprietary CAD interchange                    Evaluate licensing/SDK
  RVT          Proprietary BIM project interchange            Evaluate licensing/SDK
  USD          Advanced scene interchange                     Later

## 9.2 Import requirements

-   Validate file type and size.
-   Treat uploaded files as untrusted.
-   Scan or sandbox parsers where appropriate.
-   Show import progress and errors.
-   Preserve source file.
-   Report unsupported features rather than silently discarding them.
-   Allow users to inspect imported object hierarchy.
-   Provide a conversion summary.

## 9.3 Export requirements

-   Let users choose scope: whole project, selected objects, current
    view, drawing sheet, or component.
-   Show format-specific options.
-   Show export progress.
-   Preserve units and coordinate settings.
-   Provide clear warnings when a format cannot represent certain
    features.
-   Record export metadata and source revision.

------------------------------------------------------------------------

# 10. Persistence, Autosave, and Versioning

This is essential for a serious design tool.

## 10.1 Autosave

-   Save after meaningful operations using debouncing and safe
    checkpoints.
-   Show statuses: Saving, Saved, Offline, Save failed, Conflict.
-   Never show "Saved" until the backend confirms persistence.
-   Retry transient failures safely.
-   Keep a recoverable local working buffer where feasible.
-   Warn before navigating away if unsaved work remains.

## 10.2 Undo/redo

-   Implement command-based or operation-based history.
-   Each operation should define its inverse or use reliable
    snapshots/deltas.
-   Support grouping related operations into one undo step.
-   Ensure undo/redo updates both project data and viewport state.

## 10.3 Revisions

-   Create named checkpoints.
-   Record author, timestamp, revision message, and source.
-   Allow comparison between revisions.
-   Restore a prior revision without destroying the current one.
-   Preserve export-to-revision traceability.

## 10.4 Collaboration

MVP: project sharing and permissions, comments, and revision visibility.

Later: - Live presence. - Concurrent editing. - Object-level locking or
conflict resolution. - Collaborative review sessions. -
Organisation-level administration.

Do not promise seamless simultaneous editing until the conflict model is
designed and tested.

------------------------------------------------------------------------

# 11. Security and Privacy

-   Use a proven authentication provider or well-maintained
    authentication implementation.
-   Support secure sessions and account recovery.
-   Enforce authorisation on the server for every project and asset
    operation.
-   Use least-privilege permissions.
-   Use signed, short-lived download/upload URLs where appropriate.
-   Validate file uploads and isolate file parsing.
-   Rate-limit expensive endpoints.
-   Protect against CSRF, XSS, injection, SSRF, and insecure direct
    object references.
-   Encrypt traffic in transit.
-   Encrypt sensitive stored data where supported.
-   Keep secrets in environment/secret management systems.
-   Maintain audit logs for sharing, permissions, deletion, and
    administrative actions.
-   Provide project deletion and account data export processes.
-   Do not expose private project files through predictable public URLs.
-   Define retention and backup policies before production launch.

Suggested project roles: - Owner - Editor - Reviewer / Commenter -
Viewer

Permissions should be project-scoped initially.

------------------------------------------------------------------------

# 12. Performance and Reliability

## 12.1 Viewport performance

-   Use level-of-detail or simplified display meshes for complex scenes.
-   Avoid rebuilding all geometry after every small change.
-   Cache tessellation and reusable assets.
-   Use workers for suitable client-side computations.
-   Keep selection and camera interactions responsive.
-   Provide a scene complexity indicator or warning for very large
    models.
-   Profile on representative low-, mid-, and high-performance devices.

## 12.2 Background jobs

Use background jobs for: - Large imports. - Geometry conversion. -
High-resolution rendering. - Drawing generation when computationally
expensive. - Simulation. - Large exports.

Each job should expose: - Queued / running / succeeded / failed /
cancelled. - Progress where measurable. - Start and completion times. -
Error summary. - Retry policy. - Cancellation where safe.

## 12.3 Reliability

-   Automated database backups.
-   Object-storage lifecycle and backup strategy.
-   Health checks.
-   Structured logs.
-   Error monitoring.
-   Job retry and dead-letter handling.
-   Database migration discipline.
-   Recovery testing.

------------------------------------------------------------------------

# 13. Accessibility and Internationalisation

-   Keyboard-accessible menus, dialogs, and forms.
-   Visible focus states.
-   Screen-reader labels for non-canvas controls.
-   High-contrast options.
-   Avoid colour-only status communication.
-   Scalable UI text.
-   Clear error messages.
-   Internationalised UI strings.
-   Configurable units, decimal separators, and date formats.
-   The 3D canvas should provide accessible adjacent controls and object
    lists, recognising that a canvas cannot expose every visual
    operation directly to assistive technology.

------------------------------------------------------------------------

# 14. MVP Definition

The MVP should prove the product's core experience without pretending to
be a complete engineering suite.

## 14.1 MVP user journey

A new user can: 1. Register and sign in. 2. Open a dashboard. 3. Create
a project. 4. Choose a blank project or basic template. 5. Open a
modelling workspace. 6. Add basic 2D and 3D objects. 7. Select, move,
rotate, scale, rename, group, hide, and delete objects. 8. Edit numeric
properties. 9. Navigate the viewport. 10. Save and reopen the project.
11. Undo and redo operations. 12. Export a supported 3D visualisation
file and a basic drawing/document. 13. Share a project as viewer or
editor, if sharing is included in the MVP schedule.

## 14.2 MVP feature checklist

### Foundation

-   [ ] Authentication.
-   [ ] Dashboard.
-   [ ] Project create/open/rename/duplicate/delete.
-   [ ] Project settings and units.
-   [ ] Native project schema.
-   [ ] Persistent save and load.
-   [ ] Basic autosave state.

### Workspace

-   [ ] Interactive 3D viewport.
-   [ ] Basic 2D drawing canvas.
-   [ ] Object tree.
-   [ ] Properties panel.
-   [ ] Tool palette.
-   [ ] Camera controls.
-   [ ] Grid and axes.
-   [ ] Selection and multi-selection.
-   [ ] Transform controls.
-   [ ] Undo/redo.
-   [ ] Basic measurements.

### Geometry

-   [ ] Point/line/rectangle/circle tools.
-   [ ] Basic sketch entities.
-   [ ] Box/cube, sphere, cylinder, cone, plane.
-   [ ] Move/rotate/scale.
-   [ ] Group/ungroup.
-   [ ] Basic material and colour assignment.
-   [ ] Object visibility and locking.
-   [ ] Basic mesh handling.

### Output

-   [ ] JSON project save/load.
-   [ ] GLB/glTF export.
-   [ ] SVG export for supported 2D drawings.
-   [ ] PDF export for a basic drawing sheet or project report.
-   [ ] Import/export error handling.

### Quality

-   [ ] Unit tests for project operations.
-   [ ] Integration tests for persistence.
-   [ ] Browser tests for core user journeys.
-   [ ] Error reporting.
-   [ ] Responsive dashboard and review experience.
-   [ ] Security review of authentication, project access, and file
    handling.

The MVP does not need advanced parametric B-rep modelling, BIM, full
mechanical assemblies, or validated CAE solvers. Design the interfaces
so those can be added without rewriting the entire product.

------------------------------------------------------------------------

# 15. Roadmap

## Phase 0 --- Discovery and technical validation

Deliverables: - Confirm product name and initial audience. - Review
existing open-source and commercial-compatible geometry technologies. -
Prototype Three.js viewport interactions. - Test geometry-kernel
options, including OCCT and possible WASM/server approaches. - Decide
project schema and file strategy. - Produce architecture decision
records. - Define hosting and compute plan. - Create UI wireframes.

Exit criteria: - A documented architecture. - A working technical proof
of concept. - Identified licensing and deployment constraints. - A
prioritised MVP backlog.

## Phase 1 --- Website foundation

Deliverables: - Web app shell. - Authentication. - Dashboard. - Project
management. - Database and object storage. - Project schema. - Basic
workspace layout. - Autosave foundation.

## Phase 2 --- Interactive modelling MVP

Deliverables: - 2D and 3D viewports. - Basic primitives and sketch
tools. - Selection and transforms. - Properties panel. - Object tree and
layers. - Undo/redo. - Native save/load. - Initial exports.

## Phase 3 --- Documentation and precision

Deliverables: - Dimensions and annotations. - Drawing sheets. -
Orthographic and isometric views. - SVG/PDF/DXF pathway. - Better unit
handling. - Improved geometry precision. - STEP integration
investigation and implementation if feasible.

## Phase 4 --- Specialist Studios

Prioritise one Studio at a time based on user value and technical
readiness. A reasonable sequence is: 1. Architecture and basic building
components. 2. Mechanical parts and assemblies. 3. Product and
industrial design. 4. Automotive concept design. 5. Aerospace concept
design. 6. Electrical and industrial systems.

## Phase 5 --- Simulation integrations

-   Select suitable established solvers.
-   Build a job orchestration framework.
-   Record assumptions and solver versions.
-   Validate against known benchmark problems.
-   Expose limitations clearly.
-   Add result visualisation.

## Phase 6 --- AI-assisted workflows

-   Tool/command search.
-   Natural-language operation proposals.
-   Parameter-driven model creation.
-   AI-generated documentation assistance.
-   Confirm-before-apply workflow.
-   Audit trail and undo integration.

## Phase 7 --- Collaboration and ecosystem

-   Team workspaces.
-   Real-time presence.
-   Review and approval flows.
-   Component library and marketplace foundations.
-   Public API and extension system.
-   Desktop client planning and implementation.

------------------------------------------------------------------------

# 16. Engineering Quality and Testing Strategy

## 16.1 Unit tests

Test: - Geometry operation inputs and outputs. - Transform maths. - Unit
conversion. - Project schema validation. - Object relationships. -
Undo/redo. - Permission checks. - Export configuration.

## 16.2 Integration tests

Test: - Project save and load. - File upload and download. - Geometry
service requests. - Background job state changes. - Revision creation
and restore. - Access control across users.

## 16.3 End-to-end tests

Automate: - Sign in. - Create project. - Add objects. - Manipulate
objects. - Save. - Reload. - Export. - Share and verify permissions.

## 16.4 Geometry correctness

-   Test edge cases and invalid inputs.
-   Check unit consistency.
-   Verify geometry kernel results against known examples.
-   Keep deterministic test fixtures.
-   Test conversion round trips where possible.
-   Track known limitations of each format.

## 16.5 Performance tests

Measure: - Initial app load. - Workspace load. - Time to first viewport
render. - Interaction latency. - Save latency. - Import/export
processing time. - Scene performance across increasing object counts.

Set numeric performance budgets after measuring the first prototype on
agreed target devices. Do not invent performance claims before testing.

------------------------------------------------------------------------

# 17. Design System Direction

The visual identity should feel like a modern professional engineering
environment: precise, calm, high-information, and configurable.

Recommended characteristics: - Dark and light themes. - Neutral surfaces
with restrained accent colours. - Clear typography and numeric
alignment. - Consistent iconography. - Compact but readable toolbars. -
Dockable/resizable panels. - Contextual tool controls. - Clear visual
distinction between selected, hovered, locked, hidden, and invalid
objects. - Consistent status indicators. - A dashboard that feels
welcoming rather than overwhelming.

Avoid decorative UI that consumes viewport space. The modelling area
should remain the dominant workspace.

------------------------------------------------------------------------

# 18. API and Domain Design Guidance

Define typed domain operations rather than letting frontend components
directly mutate arbitrary scene objects.

Potential operation names: - `project.create` - `project.open` -
`project.save` - `project.revision.create` - `scene.object.create` -
`scene.object.updateTransform` - `scene.object.updateProperties` -
`scene.object.delete` - `scene.object.group` -
`scene.object.setVisibility` - `geometry.sketch.createEntity` -
`geometry.solid.createPrimitive` - `drawing.sheet.create` -
`drawing.view.generate` - `export.create` - `job.getStatus`

These are conceptual operation names, not a mandate to use a particular
API protocol.

Every operation should: - Validate the user and project permission. -
Validate payload and units. - Return structured success/error
information. - Be auditable where appropriate. - Be undoable when it
changes user-editable project state. - Avoid partial updates that leave
the project inconsistent.

Use explicit API versioning and typed request/response schemas.

------------------------------------------------------------------------

# 19. AI Agent Implementation Instructions

The coding agent should treat this document as the product direction and
build incrementally.

## 19.1 First actions

Before writing large amounts of code: 1. Inspect the existing repository
and report its structure. 2. Identify the current framework, package
manager, deployment setup, and existing conventions. 3. Preserve useful
existing work. 4. Identify missing secrets or external services without
inventing credentials. 5. Propose a short implementation plan with
milestones. 6. Create or update the project README. 7. Create an
architecture decision record for major technology choices. 8. Build the
smallest end-to-end vertical slice.

## 19.2 Required first vertical slice

The first working slice should allow a user to: - Open the website. -
Reach a dashboard. - Create a project. - Open a workspace. - See an
interactive 3D viewport. - Add a primitive object. - Select and
manipulate it. - See its properties. - Save and reload the project.

This vertical slice is more valuable than creating many empty Studio
pages.

## 19.3 Repository structure suggestion

Adapt to the existing repository rather than forcing this exact layout.

``` text
/
├── apps/
│   └── web/
│       ├── app/
│       ├── components/
│       ├── features/
│       ├── hooks/
│       ├── lib/
│       └── styles/
├── packages/
│   ├── domain/
│   ├── project-schema/
│   ├── geometry-client/
│   ├── viewport/
│   ├── drawing/
│   ├── ui/
│   └── shared/
├── services/
│   ├── api/
│   ├── geometry-worker/
│   └── job-worker/
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── product/
│   └── api/
├── tests/
├── scripts/
├── .env.example
└── README.md
```

A monorepo is optional. Use it only if it improves dependency and
release management.

## 19.4 Coding standards

-   Use TypeScript strict mode for frontend and Node code.
-   Use typed Python models and validation.
-   Keep domain logic out of UI components.
-   Avoid giant components and unstructured global state.
-   Use stable IDs for project objects.
-   Add tests for important domain operations.
-   Add loading, empty, error, and success states.
-   Do not hardcode secrets.
-   Do not commit generated files or large binary assets unnecessarily.
-   Document setup, environment variables, migrations, and deployment.
-   Keep dependencies maintained and review their licences.
-   Avoid placeholder buttons that appear functional but do nothing.
-   Do not claim a feature is complete unless it works and is tested.

## 19.5 Delivery reporting

After each milestone, report: - What was implemented. - What is
genuinely functional. - Files and modules changed. - Tests run and their
results. - Known limitations. - Required environment variables or
services. - How to run and deploy the current build. - The next
recommended milestone.

If a requirement is too large or ambiguous, create a clearly scoped
issue or proposal instead of silently implementing a misleading
approximation.

------------------------------------------------------------------------

# 20. Acceptance Criteria for the First Release

The MVP can be considered ready for an initial user test when:

1.  The website loads reliably in supported desktop browsers.
2.  A user can authenticate.
3.  A user can create, rename, open, and delete a project.
4.  The workspace displays an interactive 3D viewport.
5.  A user can create at least basic primitive geometry.
6.  A user can select, move, rotate, scale, hide, and delete objects.
7.  Numeric properties can be edited and reflected in the scene where
    supported.
8.  Undo and redo work for core operations.
9.  Project data persists after reload and across sessions.
10. Save status is accurate and failures are visible.
11. At least one useful 3D export and one useful 2D/document export
    work.
12. Project access is enforced server-side.
13. Core user journeys have automated tests.
14. The README explains local development and deployment.
15. Known limitations are documented honestly.

------------------------------------------------------------------------

# 21. Open Decisions to Resolve During Discovery

The agent should document recommendations and trade-offs for: - Final
product name and domain. - Authentication provider. - Database and
object-storage provider. - Geometry kernel and licensing. - Browser-side
versus server-side geometry processing. - 2D drafting technology. -
Background job infrastructure. - Initial supported browsers and device
requirements. - Initial project file size limits. - First specialist
Studio after the core MVP. - Whether collaboration is MVP or post-MVP. -
Whether AI features are MVP or post-MVP. - Initial subscription and
usage model, if commercialisation is intended.

Do not block the first prototype on decisions that can be safely
deferred. Do resolve decisions that affect the project schema, geometry
architecture, licensing, or data security before they become expensive
to change.

------------------------------------------------------------------------

# 22. Final Direction

Build a robust foundation, not a superficial collection of tool screens.

The first product must demonstrate that a user can create and manipulate
a persistent model through an interactive website. The underlying
architecture should make it possible to grow into a family of connected
design Studios, each specialised for a discipline but sharing the same
project system, geometry infrastructure, viewport, documentation
pipeline, asset management, and user experience.

**Immediate priority: inspect the existing repository, validate the
geometry and viewport approach, then implement the first complete
vertical slice.**

The long-term ambition is a universal, interactive design and
engineering platform. The short-term responsibility is to deliver a
small, real, dependable foundation that can grow into that ambition.
