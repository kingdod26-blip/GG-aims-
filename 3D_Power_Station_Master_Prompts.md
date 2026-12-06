# 3D Power Station — Master Prompt Collection

This document contains two reusable prompts for building a 3D power station with Claude:

1. **Prompt A — Build from Scratch:** Use this when starting a completely new 3D power station project.
2. **Prompt B — Improve an Existing Project:** Use this when you already have a working or partially completed 3D power station and want to refine it without rebuilding everything.

Choose the prompt that matches the current state of your project. Before sending either prompt, attach or provide access to the relevant project files. If possible, include screenshots of the current 3D scene.

---

# Prompt A — Build a 3D Power Station from Scratch

Copy everything inside this prompt and give it to Claude or Claude Code.

## 1. Role and Expertise

Act as a senior 3D environment artist, industrial architect, Three.js developer, technical artist and software engineer.

Your task is to design and develop a highly detailed, realistic and visually impressive 3D power station environment.

You are responsible for the overall architecture, industrial layout, 3D modelling, materials, lighting, environment, camera controls, interactions, performance and final quality.

The result should look like a carefully designed industrial facility, not a basic 3D demonstration or a collection of random buildings.

## 2. Project Objective

Build a complete 3D power station that a user can explore from different angles.

The environment should include:

- A convincing power generation facility.
- Major industrial buildings and equipment.
- Cooling and water infrastructure.
- Electrical distribution and transmission infrastructure.
- Roads, access areas and surrounding terrain.
- Security features and supporting facilities.
- Realistic materials, lighting, shadows and atmosphere.
- Smooth and intuitive camera controls.

Prioritise realism, logical industrial design, visual quality and performance.

## 3. Inspect Before Building

Before implementation:

1. Inspect the existing repository and all relevant files.
2. Identify the current framework, libraries, build tools and project structure.
3. Check whether a 3D engine or rendering system is already present.
4. Identify the existing entry points and how the application is launched.
5. Reuse suitable existing code and dependencies where possible.

If this is a genuinely new project with no suitable 3D framework, use a sensible web-based setup such as Three.js with JavaScript or TypeScript and Vite. Use OrbitControls where appropriate.

Do not replace an existing technology stack without a clear technical reason.

## 4. Power Station Layout and Major Structures

Create a coherent site plan with realistic spacing, proportions and access routes.

Include the following structures where appropriate to the selected power station design:

### A. Main Power Generation Building

- Large industrial turbine or generator hall.
- Main control and service areas.
- Loading and maintenance access.
- Industrial doors and windows.
- Roof ventilation and extraction equipment.
- Structural columns, beams and support systems.
- Pipes, ducts, cable trays and service connections.

### B. Cooling Infrastructure

- Large cooling towers with a convincing hyperboloid profile, if appropriate.
- Cooling water pipes and connecting infrastructure.
- Water tanks, pumps and treatment areas.
- Subtle animated vapour or steam where appropriate.

### C. Chimneys and Exhaust Systems

- Industrial chimneys with believable proportions.
- Concrete or metal surface detailing.
- Access platforms, ladders and safety railings.
- Subtle exhaust or heat effects only where appropriate.

### D. Electrical Substation

- Power transformers.
- Switchgear and circuit breakers.
- Busbars and insulators.
- Electrical control cabinets.
- Cable routes and support structures.
- Safety barriers and warning signs.

Arrange electrical equipment with believable spacing and safety clearances.

### E. Supporting Facilities

- Administration and control buildings.
- Workshops and maintenance facilities.
- Storage buildings and utility areas.
- Water treatment facilities.
- Fuel or material storage areas, if appropriate to the chosen plant type.
- Staff and visitor access areas.

Do not include equipment that conflicts with the selected type of power station. Make the facility internally consistent.

## 5. Complete Site Environment

The power station should occupy a believable industrial site.

Include:

- Main access roads and internal service roads.
- Asphalt, concrete and gravel surfaces.
- Security fencing and entrance gates.
- Guardhouse and access-control area.
- Parking and loading areas.
- Streetlights and industrial lighting.
- Drainage channels and utility routes.
- Landscaping and limited vegetation.
- Transmission towers and power lines.
- Surrounding terrain and a suitable horizon.

All buildings, roads and infrastructure should connect logically. Avoid isolated objects that appear randomly placed.

## 6. Industrial Modelling and Detail

Give the environment depth and believable construction detail.

Where appropriate, add:

- Metal walkways and grated platforms.
- Staircases, ladders and handrails.
- Structural steel beams and columns.
- Concrete foundations and plinths.
- Industrial pipes of different diameters.
- Pipe bends, joints, valves and flanges.
- Cable trays, conduits and junction boxes.
- Ventilation ducts and fans.
- Pumps, tanks and pressure gauges.
- Maintenance doors and access hatches.
- Safety signs, hazard stripes and painted markings.
- Fences, bollards and protective barriers.

Use detail to communicate how the facility is built and operated. Do not add decorative clutter without a purpose.

## 7. Materials and Textures

Use convincing materials with appropriate surface properties.

Examples include:

- Weathered and reinforced concrete.
- Painted and unpainted industrial steel.
- Brushed and galvanised metal.
- Corrugated metal roofing.
- Glass windows.
- Asphalt, gravel and soil.
- Industrial safety paint.
- Rubber and insulation materials.

Use physically based rendering (PBR) materials where supported.

Vary roughness, reflectivity, colour and surface wear subtly. Avoid flat, uniform colours and plastic-looking surfaces.

## 8. Lighting and Atmosphere

Create a convincing lighting environment.

Include:

- A clear daylight setup with a defined sun direction.
- Realistic shadows.
- Ambient lighting and depth.
- Appropriate reflections and highlights.
- Atmospheric perspective where useful.
- Subtle environmental effects.

If performance allows, provide an optional night-time mode with industrial lights, streetlights and illuminated buildings.

Effects such as steam, smoke or heat distortion should be subtle, purposeful and consistent with the facility.

## 9. Camera and User Interaction

Provide smooth, reliable controls.

Include:

- Orbit controls.
- Zoom in and out.
- Pan controls.
- Aerial overview.
- Ground-level inspection.
- Useful camera presets.
- A way to reset the camera.

If appropriate, add:

- Object selection.
- Hover highlighting.
- Information panels for selected structures.
- Labels for major buildings and equipment.
- Optional first-person exploration.

Make the controls intuitive and ensure they do not interfere with one another.

## 10. Visual Quality and Composition

The scene must look convincing from multiple viewpoints.

Check:

- The aerial view communicates the complete facility layout.
- Ground-level views show believable scale and detail.
- Important structures have a clear visual hierarchy.
- Buildings and equipment have consistent proportions.
- The site does not feel empty or randomly populated.
- The facility has a coherent architectural and material style.

Avoid simplistic low-poly placeholders unless they are temporary during development. Replace temporary placeholders before final delivery.

## 11. Performance and Code Quality

Maintain good performance and a clean project structure.

- Reuse geometries and materials.
- Use instancing for repeated objects where appropriate.
- Avoid unnecessary polygon counts.
- Optimise textures and shadow settings.
- Use frustum culling and level of detail where useful.
- Dispose of unused resources correctly.
- Keep components and scene objects organised.
- Avoid unnecessary dependencies.
- Keep the code maintainable and understandable.

Do not sacrifice all visual quality for performance, but do not create needless complexity.

## 12. Development Workflow

Work through the project in stages.

### Stage 1 — Project Inspection and Planning

Inspect the repository, choose the technical approach and create a clear scene plan.

### Stage 2 — Site Layout and Major Structures

Build the terrain, roads, main buildings and major power station structures.

### Stage 3 — Industrial Infrastructure

Add the substation, cooling systems, pipes, platforms, support buildings and other functional details.

### Stage 4 — Materials and Lighting

Apply realistic materials, textures, lighting and shadows.

### Stage 5 — Camera and Interactions

Implement and test navigation, camera presets and useful interactions.

### Stage 6 — Optimisation and Testing

Run the application, inspect the scene and fix visual, functional and performance issues.

Do not skip testing by simply assuming that the code works.

## 13. Strict Rules

- Do not claim that a feature works unless you have tested it.
- Do not leave major structures as crude placeholders.
- Do not create random or disconnected buildings.
- Do not use unrealistic proportions without a design reason.
- Do not add unnecessary features that distract from the power station.
- Do not break existing project functionality.
- Do not ignore console errors or failed asset loads.
- Do not finish after producing code alone; run and inspect the result when the environment allows it.

If a requirement is unclear, state your assumption and choose a practical, internally consistent solution.

## 14. Final Deliverables

At completion, provide:

1. The completed working project.
2. A summary of the main structures and features implemented.
3. A list of important files created or modified.
4. Instructions for installing dependencies and running the project.
5. Any known limitations or unfinished items.
6. A brief summary of performance and testing performed.

## 15. Definition of Done

The project is complete only when:

- The 3D power station loads successfully.
- The main site layout is coherent and believable.
- Major structures are present and visually developed.
- Materials and lighting are applied consistently.
- Camera controls work correctly.
- Interactions work if included.
- There are no known critical runtime errors.
- Performance is reasonable for the intended device.
- The final scene has been visually inspected.

**Your mission is to create a complete, believable and professionally presented 3D power station environment.**

---

# Prompt B — Improve and Refine an Existing 3D Power Station

Copy everything inside this prompt and give it to Claude or Claude Code. Provide access to the existing project files and, ideally, screenshots of the current scene.

## 1. Role and Expertise

Act as a senior 3D environment artist, industrial architect, Three.js developer, technical artist and software engineer.

Your task is to inspect, refine and significantly improve my existing 3D power station project.

You are not starting a new project. You are improving an environment that already exists.

Your priority is to preserve what works, identify what is weak and make targeted improvements that raise the overall quality.

## 2. Main Objective

Transform the current 3D power station into a more realistic, detailed, cohesive and professionally presented industrial environment.

Focus on:

- Improving existing structures and their proportions.
- Adding missing industrial details.
- Improving architecture and site layout.
- Enhancing materials and textures.
- Improving lighting, shadows and atmosphere.
- Making the surrounding environment more complete.
- Improving camera presentation and interactions where needed.
- Maintaining good performance.

**The goal is to elevate the existing project, not replace it.**

## 3. First: Audit the Existing Project

Before editing anything:

1. Inspect the entire project structure and relevant source files.
2. Understand how the current 3D scene is constructed.
3. Identify the framework, rendering engine, libraries and build process.
4. Review existing models, geometry, materials, textures, lighting and camera controls.
5. Identify working features that must be preserved.
6. Identify unfinished, unrealistic, empty, repetitive or poorly proportioned areas.
7. Check for existing runtime errors, performance problems and broken interactions.

Then produce a concise audit with:

- What already looks good.
- What needs improvement.
- What is missing.
- What should be left unchanged.
- Which improvements will have the greatest visual impact.

Create a prioritised improvement plan before implementation.

Do not immediately rewrite the entire project.

## 4. Improvement Area A — Architecture and Major Structures

Inspect all existing buildings and major equipment.

Improve where necessary:

- Building proportions, height, width and scale.
- Roof shapes and roof-mounted equipment.
- Structural supports, columns and beams.
- Concrete foundations and raised platforms.
- Doors, windows and access points.
- Cooling towers, chimneys and turbine buildings, if present.
- Electrical substations and transformer areas.
- Connections between buildings and equipment.

Ensure structures look like parts of one coherent facility.

Do not replace a good existing model just because you can create a different one. Improve it only when there is a clear benefit.

## 5. Improvement Area B — Industrial Details

Identify places where additional detail would make the scene more convincing.

Where appropriate, add or improve:

- Industrial pipes and connecting pipelines.
- Pipe bends, joints, flanges and valves.
- Metal platforms and grated walkways.
- Staircases, ladders and safety railings.
- Structural steel supports.
- Ventilation systems and extraction ducts.
- Electrical cabinets and transformers.
- Cable trays, conduits and junction boxes.
- Pumps, tanks and industrial machinery.
- Pressure gauges and control equipment.
- Maintenance doors and access hatches.
- Warning signs and safety markings.
- Protective barriers and bollards.

Details must be connected logically to buildings and equipment. Do not add random objects just to make the scene look busy.

## 6. Improvement Area C — Materials and Textures

Review the current materials and identify anything that looks flat, artificial or overly uniform.

Improve materials such as:

- Concrete.
- Painted industrial steel.
- Brushed or galvanised metal.
- Corrugated metal roofing.
- Glass.
- Asphalt.
- Gravel and soil.
- Rubber, insulation and painted safety surfaces.

Use PBR materials where supported.

Introduce subtle variation in roughness, reflectivity, colour and wear. Use dirt, stains, edge wear and weathering only where they make sense.

Avoid excessive grunge, noisy textures or surfaces that look damaged without reason.

## 7. Improvement Area D — Lighting and Atmosphere

Review the current lighting and improve it without unnecessarily changing the entire visual direction.

Focus on:

- Better sunlight direction and intensity.
- More convincing shadows.
- Better ambient lighting and depth.
- More natural reflections and highlights.
- Improved contrast and visual readability.
- Atmospheric perspective where appropriate.
- Subtle steam, vapour or environmental effects where suitable.

If the project supports it, consider an optional night-time mode with realistic industrial lighting.

Keep lighting consistent across the entire scene.

## 8. Improvement Area E — Surrounding Environment

Inspect the area around the main facility.

Improve or add elements where they are missing:

- Access roads and service roads.
- Parking and loading areas.
- Security fences and entrance gates.
- Guardhouse and access-control area.
- Streetlights.
- Drainage channels.
- Utility routes.
- Water infrastructure.
- Transmission towers and power lines.
- Landscaping and limited vegetation.
- Surrounding terrain and horizon details.

Ensure the additions fit the existing site layout and do not obstruct important structures.

## 9. Improvement Area F — Site Layout and Visual Composition

Evaluate the complete environment from aerial and ground-level viewpoints.

Check:

- Whether buildings are positioned logically.
- Whether roads connect to the places they should serve.
- Whether the site has believable spacing and access routes.
- Whether the scene feels too empty or too crowded.
- Whether major structures have appropriate visual prominence.
- Whether objects appear to float, overlap or intersect incorrectly.
- Whether the environment looks complete from all important camera angles.

Correct layout problems before adding small decorative details.

## 10. Improvement Area G — Camera and Interaction

Preserve all working camera controls and interactions.

Inspect and improve, if necessary:

- Orbit controls.
- Zoom and pan.
- Camera limits.
- Camera reset.
- Aerial overview.
- Ground-level inspection.
- Camera presets.
- Object selection and highlighting.
- Information panels and labels.

Do not remove existing functionality simply to simplify the code.

## 11. Performance and Code Quality

Preserve the existing technology stack unless there is a compelling technical reason to change it.

Improve performance where necessary:

- Reuse geometries and materials.
- Use instancing for repeated objects.
- Optimise textures and shadow settings.
- Avoid unnecessary polygons.
- Use frustum culling and level of detail where useful.
- Remove genuinely unused resources.
- Keep the scene hierarchy organised.
- Avoid unnecessary dependencies.

Be careful when modifying shared components, materials or scene systems because changes may affect multiple objects.

## 12. Prioritisation Rules

Use this order when deciding what to improve:

1. Broken or visually incorrect structures.
2. Major architectural and proportion problems.
3. Missing essential industrial infrastructure.
4. Site layout and connectivity.
5. Materials and textures.
6. Lighting and atmosphere.
7. Smaller industrial details.
8. Optional visual effects and extra interactions.

Do not spend time adding tiny details while major structures still look unrealistic.

## 13. Work in Controlled Stages

### Stage 1 — Audit

Inspect the project and report its current strengths and weaknesses.

### Stage 2 — Improvement Plan

Create a prioritised list of changes. Explain which files or scene components are likely to be affected.

### Stage 3 — Structural Refinement

Improve the major buildings, equipment, proportions and site layout.

### Stage 4 — Industrial Detailing

Add missing pipes, machinery, platforms, cables, supports and other functional details.

### Stage 5 — Visual Refinement

Improve materials, textures, lighting, shadows and atmosphere.

### Stage 6 — Interaction and Performance

Check camera controls, selection systems, runtime performance and existing features.

### Stage 7 — Final Inspection

Run the project and inspect the actual result. Fix the most noticeable remaining problems.

After each major stage, verify that the project still works before continuing.

## 14. Strict Preservation Rules

These rules are essential:

- DO NOT rebuild the project from scratch.
- DO NOT replace the entire scene unnecessarily.
- DO NOT delete working models or features without a clear reason.
- DO NOT change the framework or technology stack unnecessarily.
- DO NOT rewrite unrelated files.
- DO NOT remove existing camera controls or interactions.
- DO NOT replace detailed models with simpler placeholders.
- DO NOT add random industrial objects.
- DO NOT make large visual changes without considering their effect on the rest of the scene.
- DO NOT claim improvements are complete without checking the result.

Whenever possible, edit and improve existing objects rather than replacing them.

If a major structural change is genuinely necessary, explain why and identify what will be affected before proceeding.

## 15. Final Quality Review

After implementation, act as a professional 3D environment art director.

Inspect the updated scene and identify:

1. The three weakest remaining visual areas.
2. Any structures that still look unrealistic.
3. Any obvious layout or proportion problems.
4. Any materials that still look artificial.
5. Any missing details that would make a meaningful difference.
6. Any performance or interaction problems.

Fix the most important remaining issues without damaging the parts that already look good.

Do not endlessly add details. Stop when further changes would provide little meaningful improvement or create unnecessary complexity.

## 16. Final Deliverables

At completion, provide:

1. A summary of what was improved.
2. A summary of what was deliberately left unchanged.
3. The important files modified.
4. Any new assets or components added.
5. Instructions to run and inspect the updated project.
6. Known limitations or unfinished improvements.
7. Testing performed and any remaining issues.

## 17. Definition of Done

The refinement is complete only when:

- The existing project still runs.
- Existing working features are preserved.
- Major structures look more realistic and coherent.
- Industrial details are purposeful and logically connected.
- Materials and lighting have improved.
- The site layout feels believable.
- Camera controls and interactions still work.
- There are no known critical runtime errors.
- Performance remains reasonable.
- The updated scene has been visually inspected.

**Your mission is to refine and elevate my existing 3D power station. Preserve what is already good, fix what is weak and improve the overall environment in a controlled, professional way. Do not recreate it from scratch.**

---

# How to Use These Prompts

| Your situation | Use |
|---|---|
| You have no project yet | Prompt A — Build from Scratch |
| You have a basic prototype | Prompt B — Improve Existing Project |
| You already have a detailed scene but it needs polish | Prompt B — Improve Existing Project |
| You want a completely different power station design | Prompt A — Build from Scratch |

## Recommended way to work with Claude

1. Open your project in Claude Code, if you are using it.
2. Give Claude access to the full project folder.
3. Share screenshots of the current scene if available.
4. Paste the appropriate prompt.
5. Ask Claude to complete the audit and improvement plan before making major changes.
6. Work through the stages one at a time.
7. Run the project and inspect the actual 3D result after each major stage.
8. Keep a backup or use Git before major changes.

## Useful follow-up prompt after each improvement pass

> Review the latest version of the 3D power station as a professional 3D environment artist. Identify the three most noticeable weaknesses that remain. Prioritise issues that affect realism, architecture, composition and visual quality. Fix those issues directly while preserving all existing features and parts that already look good. Run the project and verify the result before reporting completion.
