# Universal Realism and Technical Fidelity Prompting Guide
## A comprehensive vocabulary, standards, and prompt framework for AI-generated designs

**Purpose:** This guide provides reusable terminology and prompt structures for directing AI systems to produce outputs that are visually convincing, technically coherent, physically plausible, and professionally documented.

It is intended for use across architecture, civil and structural design, product design, mechanical engineering, vehicles, aircraft concepts, industrial equipment, interiors, landscapes, digital environments, technical illustrations, simulations, and other design disciplines.

> **Core principle:** Realism is not merely making an image look convincing. A credible result must also respect geometry, materials, physics, function, context, constraints, and the limits of the available evidence.

---

# 1. The realism hierarchy

Use the right kind of realism for the task. A visually realistic render is not automatically a valid engineering design.

| Dimension | What it means | What to request |
|---|---|---|
| Visual realism | The result looks believable to the eye | Natural lighting, accurate materials, realistic proportions |
| Geometric realism | Shapes and dimensions are coherent | Dimensionally consistent geometry, correct scale |
| Physical realism | The result respects physical behaviour | Gravity, forces, heat, fluid behaviour, material response |
| Functional realism | Parts and systems have plausible purposes and relationships | Functional layout, accessible components, system integration |
| Engineering realism | The design respects engineering principles and constraints | Structural feasibility, tolerances, safety factors, verification |
| Manufacturing realism | The design could plausibly be produced | Process-aware geometry, standard components, assembly access |
| Operational realism | The design can be used and maintained in context | Ergonomics, serviceability, maintenance access |
| Environmental realism | The design responds to its surroundings | Climate, terrain, drainage, exposure, context |
| Documentation realism | Drawings and specifications are professionally useful | Legible annotations, units, revisions, schedules, conventions |

## 1.1 Recommended priority order

For technical work, ask the model to prioritize:

1. Safety and applicable requirements.
2. Functional and physical plausibility.
3. Geometric and dimensional consistency.
4. Structural and systems integration.
5. Manufacturability and maintainability.
6. Clear technical documentation.
7. Visual presentation and stylistic polish.

For concept art or presentation imagery, visual priorities can be higher, but the model should clearly label any invented or unverified technical details.

---

# 2. Universal realism vocabulary

## 2.1 General realism

- Photorealistic
- Hyperrealistic
- True-to-life
- Physically plausible
- Technically credible
- Real-world fidelity
- High-fidelity representation
- Authentic proportions
- Accurate geometry
- Material authenticity
- Contextually appropriate
- Evidence-based
- Specification-driven
- Constraint-aware
- Functionally coherent
- Detail-consistent
- Scale-accurate
- Professionally resolved
- Plausible construction
- Realistic component relationships
- Natural variation
- Controlled imperfections
- Internally consistent
- Verifiable
- Production-oriented

## 2.2 Precision and accuracy

- Precision-engineered
- Dimensionally accurate
- Geometrically constrained
- Tolerance-aware
- Scale-consistent
- Parametrically defined
- Measurement-based
- Coordinate-consistent
- Datum-referenced
- Calibration-aware
- Error-bounded
- Unit-consistent
- Repeatable
- Traceable
- Quantitatively specified
- Revision-controlled

## 2.3 Quality and completeness

- Professionally detailed
- Fully coordinated
- Systematically organized
- Technically rigorous
- Component-resolved
- Assembly-aware
- Serviceable
- Maintainable
- Accessible
- Standards-conscious
- Construction-aware
- Lifecycle-aware
- Documentation-ready
- Review-ready
- Quality-controlled

---

# 3. Architecture and building design

## 3.1 Architectural realism terms

- Architecturally plausible
- Context-sensitive design
- Site-responsive architecture
- Human-scaled proportions
- Functional spatial planning
- Coherent circulation
- Buildable geometry
- Climate-responsive design
- Daylight-conscious planning
- Passive design strategies
- Material-specific detailing
- Envelope performance
- Realistic construction assemblies
- Coordinated building systems
- Accessible spatial design
- Code-aware planning

## 3.2 Building components

Ask for credible treatment of:

- Foundations and ground conditions
- Columns, beams, slabs, and load paths
- Floors and floor build-ups
- External and internal walls
- Roof structure and roof coverings
- Doors, windows, and glazing
- Stairs, ramps, lifts, and circulation
- Balconies, terraces, and canopies
- Expansion and movement joints
- Waterproofing and damp-proofing
- Thermal and acoustic insulation
- Fire separation and escape routes
- Drainage and rainwater management
- Mechanical, electrical, and plumbing systems
- Service shafts and plant rooms
- Access panels and maintenance routes

## 3.3 Architectural performance language

- Structural load-path continuity
- Occupant circulation efficiency
- Egress planning
- Fire compartmentation
- Thermal performance
- Acoustic separation
- Moisture management
- Daylight availability
- Solar control
- Ventilation strategy
- Indoor air quality
- Energy performance
- Water efficiency
- Universal accessibility
- Durability
- Maintainability
- Lifecycle performance

## 3.4 Architectural drawing and documentation

Request:

- Dimensioned floor plans
- Site plans
- Roof plans
- Elevations
- Building sections
- Wall sections
- Enlarged construction details
- Door and window schedules
- Finish schedules
- Room data sheets
- Reflected ceiling plans
- Structural coordination drawings
- MEP coordination drawings
- Accessibility diagrams
- Fire and egress diagrams
- Area schedules
- General notes and drawing legends

**Useful instruction:** “Keep plans, elevations, sections, schedules, and 3D views coordinated. Do not allow dimensions, openings, levels, or component locations to contradict one another.”

---

# 4. Civil, structural, and infrastructure design

## 4.1 Civil engineering vocabulary

- Site grading
- Topographic coordination
- Earthworks balance
- Cut-and-fill planning
- Surface drainage
- Stormwater management
- Erosion control
- Retaining systems
- Road geometry
- Pavement design
- Utility corridors
- Right-of-way coordination
- Ground investigation
- Geotechnical constraints
- Settlement assessment
- Constructability
- Infrastructure resilience

## 4.2 Structural engineering vocabulary

- Load-bearing system
- Load path
- Structural continuity
- Stability
- Deflection control
- Buckling resistance
- Fatigue considerations
- Vibration serviceability
- Connection design
- Material strength
- Ductility
- Robustness
- Redundancy
- Foundation interaction
- Wind loading
- Seismic loading
- Thermal movement
- Serviceability limit state
- Ultimate limit state

## 4.3 Structural design checks to request

Where relevant, identify and evaluate:

- Dead loads
- Live or imposed loads
- Wind actions
- Seismic actions
- Snow or rain loads where applicable
- Temperature effects
- Soil and water pressures
- Dynamic effects
- Load combinations
- Deflection
- Stability
- Connection behaviour
- Foundation bearing
- Settlement
- Durability and exposure

Do not ask an AI model to certify structural safety. Treat generated calculations as preliminary until checked by a qualified professional using applicable codes, verified inputs, and appropriate tools.

---

# 5. Mechanical engineering and machinery

## 5.1 Mechanical realism vocabulary

- Mechanically plausible
- Kinematically consistent
- Mechanism-aware
- Motion-constrained
- Load-bearing capacity
- Torque transmission
- Power transmission
- Thermal management
- Vibration control
- Wear resistance
- Lubrication strategy
- Tolerance stack-up
- Fits and clearances
- Fastener specification
- Bearing selection
- Sealing strategy
- Assembly compatibility
- Service access
- Failure-mode awareness
- Maintainable architecture

## 5.2 Component-level detail

Consider whether the design needs:

- Shafts and couplings
- Bearings and bushings
- Gears and gear trains
- Belts, chains, and pulleys
- Springs and dampers
- Frames and housings
- Fasteners and threaded interfaces
- Seals and gaskets
- Motors and actuators
- Sensors and feedback devices
- Guards and protective covers
- Cooling and lubrication
- Cable routing
- Inspection and service points

## 5.3 Mechanical design checks

Ask the model to identify:

- Intended motion
- Degrees of freedom
- Fixed and moving components
- Interference and collision risks
- Load and torque paths
- Heat sources and dissipation
- Wear interfaces
- Assembly sequence
- Tool access
- Maintenance requirements
- Failure modes
- Unverified assumptions

**Useful instruction:** “Every visible mechanical component must have a plausible function, mounting method, clearance, and relationship to the rest of the assembly. Do not add decorative components that imply a function they cannot perform.”

---

# 6. Vehicles and transportation design

## 6.1 General vehicle realism

- Vehicle-proportioned geometry
- Chassis integration
- Suspension packaging
- Wheel and tyre clearance
- Steering geometry
- Braking-system integration
- Drivetrain packaging
- Occupant packaging
- Visibility requirements
- Crashworthiness considerations
- Thermal management
- Serviceability
- Aerodynamic drag awareness
- Ground-clearance constraints
- Manufacturing feasibility

## 6.2 Exterior and interior design

For exterior design, consider:

- Panel gaps
- Body seams
- Glass thickness and reflections
- Lighting placement
- Door and hatch clearances
- Wheel arches
- Underbody treatment
- Aerodynamic transitions
- Surface continuity

For interiors, consider:

- Human factors
- Seating posture
- Reach envelopes
- Visibility
- Controls and displays
- Entry and exit
- Storage
- Restraint-system packaging
- HVAC distribution
- Material durability
- Noise, vibration, and harshness

## 6.3 Vehicle system integration

Request a high-level systems map covering:

- Energy source
- Power conversion
- Propulsion
- Transmission
- Steering
- Suspension
- Braking
- Thermal systems
- Electrical architecture
- Control systems
- Safety systems
- Diagnostics
- Maintenance access

---

# 7. Aircraft and aerospace concept design

Use aerospace terminology to improve conceptual coherence, not to imply that a generated design is flight-certified.

## 7.1 Aeronautical realism vocabulary

- Aerodynamically plausible
- Configuration-consistent
- Weight-and-balance aware
- Centre-of-gravity awareness
- Stability and control considerations
- Structural load awareness
- Propulsion integration
- Thermal management
- Systems redundancy
- Maintainability
- Human-factors integration
- Environmental operating limits
- Certification-aware documentation

## 7.2 Aircraft features to represent coherently

- Fuselage proportions
- Wing-body integration
- Empennage arrangement
- Landing gear placement
- Cabin and cockpit volume
- Control-surface placement
- Engine integration
- Air intakes and exhausts
- Access panels
- Windows and doors
- Antenna and sensor placement
- Ground-service access
- Emergency egress concepts

## 7.3 Aerospace validation language

Ask for a clearly labelled preliminary review of:

- Mass estimates and assumptions
- Centre-of-gravity assumptions
- Aerodynamic rationale
- Structural concept
- Propulsion concept
- Systems architecture
- Environmental constraints
- Human factors
- Maintainability
- Regulatory and certification questions

Do not present AI-generated aircraft geometry or calculations as airworthy. Real aerospace development requires specialist analysis, testing, independent review, and formal certification.

---

# 8. Product and industrial design

## 8.1 Product realism terms

- Product-ready appearance
- Ergonomic proportions
- Human-centred design
- Injection-moulding awareness
- Sheet-metal manufacturability
- CNC-aware geometry
- Assembly-friendly design
- Material-process compatibility
- Fastener strategy
- Part consolidation
- Tactile surface definition
- Wear-resistant finishes
- Repairability
- Packaging efficiency
- Design for manufacture and assembly (DFMA)

## 8.2 Product detail checklist

- Overall dimensions
- User interface
- Controls and indicators
- Grip and handling
- Enclosure construction
- Fastening method
- Cable and connector routing
- Ventilation
- Heat dissipation
- Sealing and ingress protection
- Surface finish
- Label placement
- Service access
- Packaging and transport

---

# 9. Materials and surface realism

## 9.1 Material vocabulary

- Material-specific response
- Physically plausible roughness
- Accurate reflectance
- Surface anisotropy
- Micro-surface variation
- Grain direction
- Layered construction
- Edge treatment
- Realistic thickness
- Weathering
- Oxidation
- Patina
- Surface wear
- Coating thickness
- Transparency
- Translucency
- Subsurface scattering
- Thermal expansion
- Corrosion resistance

## 9.2 Material properties to specify

When technical accuracy matters, state or request:

- Density
- Elastic modulus
- Yield strength
- Ultimate strength
- Hardness
- Thermal conductivity
- Heat capacity
- Coefficient of thermal expansion
- Corrosion resistance
- Fatigue behaviour
- Fracture toughness
- Electrical conductivity
- Fire performance
- UV resistance
- Water absorption

Do not invent material property values. Ask for sourced values, identify the grade or specification, and label estimates.

## 9.3 Visual material realism

Useful phrases:

- Physically based material definition
- Scale-correct texture
- Non-uniform roughness
- Edge wear only where plausible
- Natural surface variation
- Realistic specular response
- Correct transparency and refraction
- Accurate material thickness
- Consistent texture mapping
- No plastic-looking metal
- No excessively glossy concrete
- No uniformly perfect surfaces

---

# 10. Rendering, lighting, cameras, and image quality

## 10.1 Rendering terminology

- Physically Based Rendering (PBR)
- Global illumination
- Ray tracing
- Path tracing
- Ambient occlusion
- High Dynamic Range Imaging (HDRI)
- Screen-space reflections
- Volumetric lighting
- Subsurface scattering
- Physically plausible exposure
- Colour management
- Tone mapping
- Depth of field
- Motion blur
- Anti-aliasing
- High-resolution texture maps

## 10.2 Lighting realism

- Natural light direction
- Physically plausible light falloff
- Soft contact shadows
- Accurate bounce lighting
- Realistic colour temperature
- Balanced exposure
- Indirect illumination
- Diffuse and specular separation
- Environment-consistent reflections
- Avoid clipped highlights
- Avoid crushed shadows
- Avoid artificial glow

## 10.3 Camera and composition

- Correct perspective
- Realistic focal length
- Camera-height consistency
- Natural field of view
- Orthographic projection for technical views
- Perspective projection for presentation views
- Consistent horizon
- Accurate vanishing points
- Controlled depth of field
- Scale-reference objects
- Undistorted technical geometry

## 10.4 Presentation views

Request separate views when needed:

- Front
- Rear
- Left side
- Right side
- Top
- Bottom
- Three-quarter perspective
- Isometric
- Exploded assembly
- Section cut
- Detail close-up
- Contextual environment
- Orthographic technical sheet

---

# 11. Physics and simulation terminology

## 11.1 Core simulation vocabulary

- Real-time physics
- Rigid-body dynamics
- Soft-body dynamics
- Collision detection
- Contact mechanics
- Constraint solving
- Kinematics
- Dynamics
- Multibody simulation
- Computational fluid dynamics (CFD)
- Heat-transfer simulation
- Finite element analysis (FEA)
- Modal analysis
- Vibration analysis
- Fatigue analysis
- Nonlinear material behaviour
- Boundary conditions
- Mesh convergence
- Sensitivity analysis
- Numerical stability

## 11.2 Simulation specification

A useful simulation request should state:

1. The question being investigated.
2. The physical system and geometry.
3. The material properties.
4. The initial conditions.
5. The loads or inputs.
6. The boundary conditions.
7. The environment.
8. The solver or method, if known.
9. The output variables.
10. The validation method and limitations.

## 11.3 Avoid false simulation claims

Do not accept statements such as “fully physics-accurate” without evidence. Request:

- Governing assumptions
- Equations or model description
- Input provenance
- Boundary conditions
- Solver settings
- Mesh or timestep sensitivity
- Validation data
- Error estimates
- Known limitations

---

# 12. Ergonomics, accessibility, and human factors

## 12.1 Human-centred design vocabulary

- Anthropometric awareness
- Ergonomic reach
- Comfortable posture
- Inclusive design
- Universal accessibility
- Cognitive load
- Visual hierarchy
- Tactile feedback
- User error prevention
- Clear affordances
- Accessible circulation
- Safe interaction
- Human-machine interface
- Context of use
- User testing

## 12.2 Human factors to consider

- User size and variation
- Reach and visibility
- Posture and movement
- Strength requirements
- Dexterity
- Lighting and contrast
- Noise
- Cognitive demands
- Accessibility needs
- Emergency operation
- Maintenance personnel
- Different operating environments

Never treat a single anthropometric value as suitable for every population. Use relevant standards and user testing.

---

# 13. Environmental and contextual realism

## 13.1 Environmental vocabulary

- Climate-responsive
- Site-specific
- Terrain-aware
- Contextually integrated
- Weather-resistant
- Drainage-conscious
- Solar-orientation aware
- Wind-exposure aware
- Heat-island conscious
- Low-impact
- Resource-efficient
- Resilient
- Lifecycle-conscious
- Biodiversity-sensitive
- Water-sensitive design

## 13.2 Contextual details

Depending on the project, consider:

- Location and climate
- Sun path
- Prevailing winds
- Rainfall
- Temperature range
- Humidity
- Terrain
- Soil conditions
- Flood risk
- Surrounding buildings
- Local infrastructure
- Available materials
- Construction practices
- Maintenance capacity
- Local regulations

---

# 14. Manufacturing, assembly, and maintenance

## 14.1 Manufacturing vocabulary

- Design for Manufacture (DFM)
- Design for Assembly (DFA)
- Design for Manufacture and Assembly (DFMA)
- Process-aware geometry
- Standardized components
- Tolerance allocation
- Tool accessibility
- Fixture accessibility
- Material yield
- Part consolidation
- Modular construction
- Repeatable production
- Quality inspection
- Supply-chain awareness

## 14.2 Manufacturing questions

Ask:

- What process could produce each part?
- Are wall thicknesses and radii appropriate?
- Can the part be removed from its mould or fixture?
- Can tools reach the fasteners?
- Are tolerances realistic for the process?
- Can parts be assembled in a logical order?
- Are standard parts available?
- Can the design be inspected?
- Can worn parts be replaced?
- Can the product be transported and packaged?

## 14.3 Maintenance and lifecycle vocabulary

- Serviceability
- Replaceable modules
- Inspection access
- Preventive maintenance
- Condition monitoring
- Repairability
- Component traceability
- Spare-parts strategy
- End-of-life planning
- Recyclability
- Lifecycle assessment
- Operational durability

---

# 15. Technical drawings, blueprints, and CAD output

## 15.1 CAD terminology

- Parametric CAD
- Feature-based modelling
- Constraint-driven sketching
- Solid modelling
- Surface modelling
- Boundary representation (B-rep)
- Constructive solid geometry (CSG)
- Mesh modelling
- Assembly modelling
- Configuration management
- Model hierarchy
- Reference geometry
- Design intent
- Associative dimensions
- Model-based definition (MBD)

## 15.2 Drawing terminology

- Orthographic projection
- Isometric projection
- Section view
- Detail view
- Auxiliary view
- Hidden lines
- Centre lines
- Datum references
- Dimension chains
- Geometric dimensioning and tolerancing (GD&T)
- Surface-finish symbols
- Welding symbols
- Revision block
- Title block
- Bill of materials (BOM)
- General tolerances
- Drawing scale

## 15.3 Drawing quality requirements

- Legible text at intended print size
- Consistent line weights
- Correct units
- Unambiguous dimensions
- Consistent symbols
- Clearly identified datums
- No overlapping annotations
- No conflicting dimensions
- Appropriate scale
- Complete title block
- Revision and status information
- Cross-view consistency

**Important:** An image that resembles a blueprint is not necessarily a valid drawing. Technical drawings must be generated from controlled geometry and checked dimensions wherever possible.

---

# 16. Accuracy, evidence, and standards

## 16.1 Evidence-based terminology

- Source-backed
- Reference-verified
- Standards-aligned
- Assumption-transparent
- Traceable
- Independently reviewable
- Calculation-supported
- Test-validated
- Uncertainty-aware
- Evidence-ranked
- Version-controlled

## 16.2 Standards language

Use phrases such as:

- Identify applicable local codes and standards.
- State the edition and publication date.
- Distinguish mandatory requirements from recommendations.
- Identify jurisdiction-specific requirements.
- Cite the source of numerical limits.
- Flag conflicting requirements.
- Do not claim compliance without a documented check.
- Request professional review where required.

Relevant standards vary by jurisdiction and discipline. Examples of standards families include ISO, IEC, EN, ASTM, ASME, IEEE, and locally adopted building and safety codes. The applicable standard must be selected for the actual project, location, use, and date.

## 16.3 Confidence labels

Require the model to classify important claims:

- **Verified:** supported by a cited authoritative source or validated calculation.
- **Calculated:** derived from stated inputs and a disclosed method.
- **Estimated:** approximate, with assumptions stated.
- **Conceptual:** illustrative and not validated.
- **Unknown:** insufficient information.
- **Requires review:** needs a qualified specialist or test.

---

# 17. Anti-artifact and anti-hallucination instructions

Use these instructions to reduce common AI design problems:

- Do not invent dimensions without labelling them as assumptions.
- Do not invent standards, certifications, test results, or material specifications.
- Do not create impossible intersections or disconnected geometry.
- Do not add components without a defined purpose.
- Do not allow components to pass through one another.
- Do not use inconsistent scales between views.
- Do not create unsupported claims of structural or operational safety.
- Do not hide unresolved interfaces behind attractive rendering.
- Do not confuse visual detail with engineering completeness.
- Do not present a conceptual model as production-ready.
- Do not silently change user-specified dimensions.
- Do not omit inconvenient constraints.
- Do not make all surfaces perfectly smooth or uniformly reflective.
- Do not introduce arbitrary labels or unreadable pseudo-text.
- Do not use decorative details that contradict the intended manufacturing process.

## 17.1 Negative prompt vocabulary for visual generation

When supported by the model, consider:

- No distorted geometry
- No impossible joints
- No floating components
- No intersecting parts
- No inconsistent dimensions
- No warped perspective
- No duplicated components
- No random fasteners
- No nonsensical labels
- No illegible annotations
- No fake technical symbols
- No excessive ornamentation
- No implausible material behaviour
- No artificial symmetry where it is not intended
- No unsupported claims of functionality

Negative prompts improve direction but cannot guarantee technical correctness.

---

# 18. Universal master prompt

Copy and adapt this prompt for almost any design task.

```text
REALISM, TECHNICAL FIDELITY, AND PROFESSIONAL QUALITY DIRECTIVE

Develop the requested result with the highest appropriate level of visual,
geometric, physical, functional, and technical realism.

PRIMARY OBJECTIVE
Create a result that is credible in the real world, not merely attractive
in an image. Prioritize functional logic, dimensional consistency,
physically plausible geometry, authentic materials, and context-sensitive
design.

REALISM REQUIREMENTS
- Use realistic proportions, scale, dimensions, and component relationships.
- Respect the relevant physical principles and engineering constraints.
- Use materials whose properties and appearance suit their intended roles.
- Ensure that visible components have plausible functions and mounting
  relationships.
- Account for clearances, access, interfaces, movement, and maintenance.
- Keep all views, diagrams, dimensions, and specifications coordinated.
- Use natural imperfections only where appropriate and physically plausible.

TECHNICAL REQUIREMENTS
- State the assumptions and constraints before relying on them.
- Use consistent units and coordinate references.
- Distinguish verified facts from calculations, estimates, and concepts.
- Identify missing information rather than silently inventing it.
- Identify relevant codes and standards for the project's jurisdiction.
- Do not claim compliance, safety, certification, or manufacturability
  without evidence and appropriate verification.
- Explain important design decisions and trade-offs.

VISUALIZATION REQUIREMENTS
- Use physically based materials and realistic lighting where applicable.
- Maintain accurate perspective and scale.
- Provide useful orthographic, sectional, isometric, and detail views
  where relevant.
- Keep annotations legible and technically meaningful.
- Avoid distorted geometry, arbitrary details, and visual artifacts.

FUNCTIONAL AND PRACTICAL REQUIREMENTS
- Consider assembly, operation, user interaction, servicing, and repair.
- Check component interfaces and identify potential clashes.
- Consider environmental conditions and lifecycle performance.
- Prefer practical, coherent solutions over unnecessary complexity.

QUALITY CONTROL
Before presenting the result, conduct a structured review for:
1. Geometric consistency.
2. Dimensional consistency.
3. Functional plausibility.
4. Physical and material plausibility.
5. Component integration.
6. Accessibility and maintainability.
7. Manufacturing or construction feasibility.
8. Documentation clarity.
9. Unresolved risks and assumptions.

OUTPUT
Provide the design, supporting views, dimensions, specifications,
assumptions, design rationale, validation status, and a list of unresolved
items appropriate to the task.

Never describe an unverified concept as a validated real-world solution.
The final output should be professionally presented, technically coherent,
and honest about its limitations.
```

---

# 19. Discipline-specific prompt add-ons

Append one of these blocks to the universal master prompt.

## 19.1 Architecture add-on

```text
ARCHITECTURAL DESIGN MODE

Treat the project as a coordinated architectural design. Address site
conditions, orientation, circulation, spatial functionality, accessibility,
building envelope, structure, drainage, daylight, ventilation, fire and
egress considerations, and building services.

Keep floor plans, elevations, sections, schedules, and 3D representations
consistent. Show realistic construction assemblies and identify details
that require structural, fire, building-services, or code review.
```

## 19.2 Mechanical design add-on

```text
MECHANICAL DESIGN MODE

Treat the project as a coherent mechanical assembly. Define the function
of each major component, its interfaces, movement, support, fastening,
clearances, load paths, thermal behaviour, and maintenance requirements.

Identify possible interference, tolerance, wear, vibration, lubrication,
and assembly issues. Distinguish conceptual geometry from validated
mechanical performance.
```

## 19.3 Product design add-on

```text
PRODUCT DESIGN MODE

Develop the product around user needs, ergonomics, material suitability,
manufacturing processes, assembly, durability, serviceability, and
packaging. Explain the likely production method for major parts and
identify design features that may complicate manufacture or repair.
```

## 19.4 Vehicle concept add-on

```text
VEHICLE DESIGN MODE

Develop a coherent vehicle concept with plausible occupant packaging,
chassis layout, wheel and tyre clearances, suspension space, steering,
braking, propulsion, thermal management, electrical systems, visibility,
and service access.

Keep exterior styling consistent with the proposed internal packaging.
Identify all major assumptions and avoid claiming roadworthiness or
certification without proper engineering validation.
```

## 19.5 Technical documentation add-on

```text
TECHNICAL DOCUMENTATION MODE

Generate coordinated technical documentation from the controlled design.
Include appropriate orthographic views, sections, details, dimensions,
units, datums, schedules, legends, notes, revision information, and
bill of materials where relevant.

Do not fabricate dimensions or technical symbols. Flag missing information
and identify the source of every critical specification.
```

---

# 20. Prompt structure for consistent results

A strong prompt is more effective when it specifies the project rather than relying on adjectives alone.

Use this structure:

| Prompt element | What to provide |
|---|---|
| Object | What is being designed |
| Purpose | What it must do |
| Context | Where and how it will be used |
| Scale | Dimensions, capacity, or reference size |
| Constraints | Space, cost, materials, rules, limits |
| Function | Required behaviour and interfaces |
| Materials | Preferred or required materials |
| Style | Visual language and aesthetic direction |
| Output | Model, drawing, render, schedule, or report |
| Validation | Checks and evidence required |
| Unknowns | What the model must ask or flag |

## 20.1 Example

**Weak prompt:**

“Design a realistic modern house.”

**Stronger prompt:**

“Develop a contemporary two-storey residential concept for a specified site. Use a clear room schedule, realistic circulation, coherent structural grids, climate-responsive orientation, practical daylight and ventilation strategies, accessible circulation, and plausible construction materials. Produce coordinated floor plans, elevations, sections, a site plan, and a photorealistic exterior visualization. State all assumed dimensions, identify applicable local requirements, and clearly label the design as conceptual until reviewed by qualified professionals.”

---

# 21. Quality-assurance checklist

Use this checklist before accepting an AI-generated result.

## Visual review

- [ ] Proportions look credible.
- [ ] Scale is consistent.
- [ ] Materials behave plausibly.
- [ ] Lighting and reflections are coherent.
- [ ] Perspective is appropriate.
- [ ] Text and annotations are legible.
- [ ] No obvious image-generation artifacts remain.

## Geometry review

- [ ] Dimensions are internally consistent.
- [ ] Components connect correctly.
- [ ] No unintended intersections exist.
- [ ] Clearances are plausible.
- [ ] Openings and interfaces align.
- [ ] Views agree with each other.
- [ ] Units and coordinate references are consistent.

## Functional review

- [ ] Every major component has a purpose.
- [ ] Required movement or operation is plausible.
- [ ] Users can access intended controls.
- [ ] Assembly is possible in principle.
- [ ] Maintenance access is considered.
- [ ] Environmental conditions are considered.
- [ ] Failure modes and risks are identified.

## Evidence and validation review

- [ ] Assumptions are stated.
- [ ] Sources are credible and traceable.
- [ ] Calculations show inputs and methods.
- [ ] Estimates are labelled.
- [ ] Applicable standards are identified.
- [ ] Unverified claims are clearly marked.
- [ ] Specialist review is identified where necessary.

---

# 22. Short high-impact phrase bank

Use these compact phrases when you do not need a full prompt.

### For visual output
- “Prioritize physically based visual realism.”
- “Use authentic material response and scale-correct textures.”
- “Maintain realistic proportions and natural imperfections.”
- “Use accurate perspective and coherent lighting.”
- “Avoid the polished but artificial AI-render appearance.”

### For technical output
- “Prioritize dimensional and geometric consistency.”
- “Respect real-world functional and physical constraints.”
- “Make every component purposeful and interface-aware.”
- “Identify assumptions and unresolved engineering questions.”
- “Do not invent specifications or claim unverified compliance.”

### For construction and manufacturing
- “Design with construction and assembly feasibility in mind.”
- “Use process-appropriate geometry and realistic tolerances.”
- “Consider tooling, access, fastening, inspection, and repair.”
- “Identify parts that may be difficult to manufacture or install.”

### For documentation
- “Generate coordinated, dimensionally consistent views.”
- “Use standard technical drawing conventions.”
- “Keep annotations legible and unambiguous.”
- “Separate conceptual presentation from engineering documentation.”

### For final review
- “Perform a multidisciplinary consistency review.”
- “Identify clashes, omissions, assumptions, and contradictions.”
- “Report confidence and validation status for major claims.”
- “Prefer a technically honest result over an impressive unsupported one.”

---

# 23. Final guidance

The strongest realism prompts combine four things:

1. **Specificity:** define the object, purpose, context, dimensions, and constraints.
2. **Technical vocabulary:** use the terminology of the relevant discipline.
3. **Verification:** require assumptions, calculations, sources, and validation status to be visible.
4. **Consistency:** require every view, component, dimension, and specification to agree.

A useful rule is:

> **Do not ask an AI model to make something merely look real. Ask it to make the design coherent with the rules of the real world, show the evidence behind important decisions, and clearly identify what remains unverified.**

This guide is a prompting reference, not a substitute for engineering calculations, building approvals, professional design review, physical testing, or regulatory certification.
