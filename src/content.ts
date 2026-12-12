// All site copy and media references. Facts come from the 3/31 design review,
// the ME473 final presentation, the weekly meeting notes and the CAD file dates
// (see CONTEXT/CFD Images/CFD_notes.md and CONTEXT/solidworks_iterations.md).
// Fall 2026 dates (stages 09-12 and the build steps) follow the team's own
// Fall 2026 timeline, which is the source of truth where they disagree.

const cfd = (f: string) => `/media/cfd/${f}.jpg`
const cad = (f: string, ext = 'jpg') => `/media/cad/${f}.${ext}`
const build = (f: string) => `/media/build/${f}.jpg`
const feaImg = (f: string) => `/media/fea/${f}.png`

export const partCount = 61

export const project = {
  year: '2026',
  team: 'Team 5',
  club: 'City College Formula Racing',
  title: 'Front Wing',
  course: 'ME473 Senior Design',
  full: '2026 Team 5 Senior Design Project: City College Formula Racing, Front Wing',
  members: ['Derek', 'Gerasimos', 'Oliver', 'Rin', 'Sandra', 'Soteri'],
  /* where the site lives (fly.toml); public/qr-site.svg encodes this, so regenerate it if it moves */
  url: 'https://ccfr-front-wing.fly.dev',
}

export const specs = [
  { label: 'Span', value: '1372', unit: 'mm' },
  { label: 'Elements', value: '3', unit: 'E423 · S1223 · S1223' },
  { label: 'Downforce (CFD)', value: '215', unit: 'N, conservative' },
  { label: 'Peak stress (FEA)', value: '52.8', unit: 'MPa von Mises, at a rod hole' },
  { label: 'Max deflection', value: '3.3', unit: 'mm' },
]

export interface Figure {
  src: string
  caption: string
  kind: 'cfd' | 'cad' | 'fea' | 'photo'
}

/** A labelled list of dimensions, shown in a stage card. */
export interface Dims {
  title: string
  note?: string
  rows: [string, string][]
}

export interface Stage {
  id: string
  n: string
  when: string
  title: string
  finding: string
  decision: string
  verdict: 'carried' | 'revised' | 'final'
  figures: Figure[]
  dims?: Dims
}

export const evolution: Stage[] = [
  {
    id: 'airfoil',
    n: '01',
    when: 'Mar 2026',
    title: 'Airfoil trade study',
    finding:
      'Fifteen airfoils were run in 2D in Ansys Fluent at a 305 mm chord, simulated using the SST K-Omega turbulence model. E423 gave the best lift-to-drag balance for the main element and S1223 for the flap.',
    decision: 'Main element E423, secondary S1223. A second element turns the wake as well as adding load.',
    verdict: 'carried',
    figures: [
      { src: cfd('a1_2d_airfoil-trade-study-results-table'), caption: 'Lift, drag, CL, CD and CL/CD for each candidate airfoil at a 305 mm chord.', kind: 'cfd' },
      { src: cfd('a2_2d_single-vs-dual-element-velocity'), caption: 'Velocity near the ground: dual element E423 + S1223 (left) against a single element (right).', kind: 'cfd' },
    ],
  },
  {
    id: 'flap',
    n: '02',
    when: 'Mar 24 – Apr 23',
    title: 'Two-element setups',
    finding:
      'With the pair chosen, ten setups placed a 200 mm S1223 behind the E423. They varied the flap’s height above the main element’s trailing edge (0–20 mm), the distance between leading edges (200–300 mm), the main chord (305–355 mm) and both angles of attack, and logged downforce and drag for each.',
    decision: 'Setup 9 was carried forward: a 355 mm main element at −5° and the flap at −15°, 300 mm behind it and 10 mm above its trailing edge. The deck credits the flap with about 30 N per meter of span.',
    verdict: 'carried',
    figures: [
      { src: cfd('a3_2d_second-element-aoa-sweep-10-to-4deg'), caption: 'Setups 10, 9, 8, 6, 5 and 4: the two-element section. Circles mark the slot flow.', kind: 'cfd' },
    ],
  },
  {
    id: 'mloft',
    n: '03',
    when: 'by Mar 31',
    title: 'The M-loft',
    finding:
      'The first 3D run lofted a single element into an M. Its wake splits into two arches, steering air around the front tires instead of into them.',
    decision: 'The M-shaped center became a defining feature of the wing.',
    verdict: 'carried',
    figures: [
      { src: cfd('b1_3d_m-loft-single-element-wake-velocity'), caption: 'Velocity iso-surface behind the M-lofted element: two arches of wake.', kind: 'cfd' },
      { src: cfd('b2_3d_m-loft-single-element-static-pressure'), caption: 'Static pressure on the M-shaped trailing edge, −216 to +137 Pa.', kind: 'cfd' },
    ],
  },
  {
    id: 'endplates',
    n: '04',
    when: 'by Mar 31',
    title: 'Endplates',
    finding:
      'Endplates were studied as vortex generators. They cut downwash and keep the tip vortices narrow, so the vortices stay off the wheels.',
    decision: 'Endplates added to both tips. They were designed around a 0.200 in (5 mm) honeycomb panel, but the built wing uses 1/8 in (3.2 mm) acrylic instead.',
    verdict: 'carried',
    figures: [
      { src: cfd('b8_3d_endplate-tip-vortex-velocity'), caption: 'Velocity around the tip vortex curling off the endplate, 0 to 26.5 m/s.', kind: 'cfd' },
      { src: cfd('b5_3d_endplate-tip-vortex-front-view'), caption: 'From the front: vortex tubes curl off both endplates.', kind: 'cfd' },
      { src: cfd('b3_3d_endplate-study-velocity-pathlines'), caption: 'Pathlines over the slotted section. Low-velocity flow rolls up at the plate.', kind: 'cfd' },
      { src: cfd('b6_3d_endplate-study-turbulent-ke'), caption: 'Turbulent kinetic energy along the span, 0 to 6.5 m²/s².', kind: 'cfd' },
      { src: cfd('b7_3d_endplate-study-turbulent-ke-side'), caption: 'The same TKE field from the side, bulging at the endplate.', kind: 'cfd' },
      { src: cfd('b4_3d_endplate-study-closeup-velocity'), caption: 'Close-up at the endplate and trailing-edge junction.', kind: 'cfd' },
    ],
  },
  {
    id: 'tire',
    n: '05',
    when: 'Apr 24',
    title: 'Two elements meet the tire',
    finding:
      'The two-element wing went into a domain with a Hoosier 16×7.5 tire. The low-velocity wake still hit the tire.',
    decision: 'Two elements are not enough to clear the tire. Setup 11 is Setup 9 with a third element added: an S1223 with a 100 mm chord at −30°.',
    verdict: 'revised',
    dims: {
      title: 'Setup 11 layout, kept for the final wing',
      note: 'From the team’s dimensioned sketch in the weekly notes. Only the third element’s angle changed afterwards, in Setup 12.',
      rows: [
        ['Main element', 'E423, 355 mm chord, −5°'],
        ['Second element', 'S1223, 200 mm chord, −15°. Leading edge 300 mm behind the main element’s, 10 mm above it (to the foil’s lowest point)'],
        ['Third element', 'S1223, 100 mm chord, −30° here, −45° from Setup 12. Leading edge 480 mm behind the main element’s, 10 mm above the second (to the foil’s bottom)'],
        ['Element stack', '570 ± 0.5 mm, front to back'],
        ['Endplates', '575 × 240 mm, 5 mm thick at most'],
        ['Outer bay', '525 mm between plates'],
        ['M-center', '312 mm, fin to fin'],
        ['Half span', '686 mm, so 1372 mm across the car'],
      ],
    },
    figures: [
      { src: cfd('c1_2d_two-element-with-tire-velocity'), caption: 'E423 + S1223 ahead of the tire (circle). The wake is still striking it.', kind: 'cfd' },
      { src: cad('setup11-sketch'), caption: 'The Setup 11 sketch from the weekly notes: chords, angles, spacing and the overall envelope.', kind: 'cad' },
      { src: cfd('c2_3d_two-element-s1223-flap-velocity-pathlines'), caption: '3D pathlines over the two-element wing with the 15° S1223 flap.', kind: 'cfd' },
    ],
  },
  {
    id: 'third',
    n: '06',
    when: 'Apr 29',
    title: 'The third element',
    finding:
      'Setup 12 steepens the third element, the 100 mm S1223, from 30° to 45°. The wake now lifts up and over the tire. Scaled to the track width, the wing spans 1372 mm.',
    decision: 'Final aerodynamic layout: three elements, 215 N of downforce (conservative).',
    verdict: 'final',
    figures: [
      { src: cfd('d3_3d_three-element-wake-over-tire-pathlines'), caption: 'The upwashed wake lifting over the tire. This was the title-slide result.', kind: 'cfd' },
      { src: cfd('d4_side-streamlines-final-wing-wake-clearing-tire'), caption: 'Side cut: streamlines from the three-element wing arch over the tire.', kind: 'cfd' },
      { src: cfd('d2_3d_three-element-with-tire-pathlines'), caption: 'Pathlines through all three elements, turned up and outward around the tire.', kind: 'cfd' },
      { src: cfd('d1_3d_three-element-with-tire-velocity'), caption: 'Velocity, 0 to 33.8 m/s. The wake envelope rises over the tire.', kind: 'cfd' },
    ],
  },
  {
    id: 'fea',
    n: '07',
    when: 'May 18',
    title: 'Structure check',
    finding:
      'Static studies in SolidWorks Simulation on a half-wing model. The first, on May 18, treated the three foils as one body and gave 30 MPa and 7 mm. It was run again on the sectioned wing with no fiberglass skin, fixed at the inner wall and meshed into 293,528 elements.',
    decision: 'Most of the wing stays under 5 MPa von Mises. The 52.8 MPa peak sits only at a rod hole in the fixed wall, and the endplate deflects 3.3 mm at most. The layout was cleared for fall detailing.',
    verdict: 'carried',
    figures: [
      { src: feaImg('a3_displacement-ures'), caption: 'Resultant displacement: 0 at the fixed plate rising to 3.3 mm at the top corner of the far plate.', kind: 'fea' },
      { src: feaImg('a2_von-mises-stress'), caption: 'Von Mises stress, half wing with no skin. The 52.8 MPa peak sits at a rod hole in the fixed plate. Elsewhere the wing stays dark blue.', kind: 'fea' },
      { src: feaImg('a4_von-mises-probed-values'), caption: 'Probed stresses: under 5 MPa across the elements and plates, 8–12 MPa on the section beyond the fixed plate, 47 MPa beside the peak hole.', kind: 'fea' },
      { src: feaImg('a1_mesh-details'), caption: 'The solid mesh: blended curvature-based, 293,528 elements from 15 mm down to 0.75 mm, 0.5% distorted.', kind: 'fea' },
    ],
  },
  {
    id: 'solid',
    n: '08',
    when: 'Apr 10 – Oct 6',
    title: 'Design freeze and materials',
    finding:
      'The spring freeform became one full-width, three-element solid with a lofted M-center. Until mid-September, manufacturing was only discussed in general terms, with no materials chosen. A Sep 17 review with the club president led to a near-final model on Sep 21. Minor updates to the design were made, including the bending of the back end of the outer plates and the reduction in size of the inner plates. The general design made its final iteration by Sep 23.',
    decision: 'Sep 25: the sponsor confirmed in writing that it doesn’t use carbon fiber. As an alternative to carbon fiber, fiberglass was selected for its affordability.\nOct 6: CNC access and foam cost ruled out machining, so the elements would be 3D printed in PETG.',
    verdict: 'revised',
    figures: [
      { src: cad('6_1_initial_freeform'), caption: 'Apr 10: the initial freeform surface.', kind: 'cad' },
      { src: cad('9_20_initial_explodedview', 'png'), caption: 'Sep 20: the first exploded view, before the design freeze.', kind: 'cad' },
    ],
  },
  {
    id: 'dfm',
    n: '09',
    when: 'Oct 20 – 25',
    title: 'Designed for the printer',
    finding:
      'On Oct 20 the vendor list was cut and the order moved to another supplier. Test prints started on Oct 22, held together with pins generated by the slicing software.',
    decision: 'Oct 25: ribs and part splits were modeled directly in SolidWorks. Each element became PETG-printed sections around aluminum ribs, with dowel holes through the stack. The sections were sized for the Bambu Lab H2D Pro, and even then each one only fit laid across the diagonal of its print bed. For simpler assembly, the center element was redesigned to reduce the number of ribs and 3D prints needed.',
    verdict: 'revised',
    figures: [
      { src: cad('10_27_assembly_wireframe', 'png'), caption: 'Oct 27: the assembly in wireframe.', kind: 'cad' },
      { src: cad('10_27_shellcutaway', 'png'), caption: 'Shell cutaway: the printed skin around its rib.', kind: 'cad' },
      { src: cad('10_27_sidefoil_dowels', 'png'), caption: 'Side foils with dowel paths through the stack.', kind: 'cad' },
      { src: cad('10_27_secondary_elem'), caption: 'A secondary element along the way, later lightened.', kind: 'cad' },
    ],
  },
  {
    id: 'rev',
    n: '10',
    when: 'Oct 31 – Nov 6',
    title: 'Lighter, then reprinted',
    finding:
      'Oct 31: tolerances were adjusted and the parts shelled to cut weight. The center lost one rib, which also meant fewer parts to assemble. Nov 4: the first secondary and tertiary elements were printed, but they were too dense once reinforcement was added. They were re-shelled and reprinted. The tertiary is printed the same way as the other two elements.',
    decision: 'Nov 6: tolerances were opened up for the aluminum rods and the assembly file was reorganized.',
    verdict: 'revised',
    figures: [
      { src: cad('10_31_revision', 'png'), caption: 'Oct 31: the SD_Assem_10_31 feature tree.', kind: 'cad' },
      { src: cad('image--2'), caption: 'The ribs, cut down for weight.', kind: 'cad' },
      { src: cad('img_1256'), caption: 'The revised thin ribs.', kind: 'cad' },
      { src: cad('img_1254'), caption: 'Rib placement between the printed tertiary segments.', kind: 'cad' },
    ],
  },
  {
    id: 'final',
    n: '11',
    when: 'Nov 10 – 17',
    title: 'Final CAD and cut files',
    finding:
      'Nov 10: an outer plate was laser cut first to check its angles and how it connected to the elements. Nov 17: the rib file was set up for the waterjet.',
    decision: 'The final model has 61 parts: 18 PETG-printed element sections, 5 M-center pieces, 16 aluminum ribs, 4 walls and 18 dowels.',
    verdict: 'final',
    figures: [
      { src: cad('screenshot-2026-11-22-112727', 'png'), caption: 'Final assembly, see-through.', kind: 'cad' },
      { src: cad('screenshot-2026-11-22-112944', 'png'), caption: 'Final assembly from the front.', kind: 'cad' },
      { src: cad('img_1258'), caption: 'The M-bow subassembly.', kind: 'cad' },
    ],
  },
]

export interface BuildStep {
  id: string
  n: string
  when: string
  title: string
  body: string
  photos: { src: string; caption: string }[]
}

export const buildSteps: BuildStep[] = [
  {
    id: 'print',
    n: 'B1',
    when: 'Oct 22 – Nov 4',
    title: 'Print the element sections',
    body: 'Every printed part is PETG. Test prints began on Oct 22 on a Bambu Lab H2D Pro. Even cut into three sections, each element was too long to print square on the bed, so every section was laid across the bed’s diagonal. The prototype secondaries and tertiaries were deemed too dense given our design specifications, so they were re-shelled and reprinted. The tertiary is printed the same way as the other two elements.',
    photos: [
      { src: build('img_3340'), caption: 'A section mid-print.' },
      { src: build('img_1121'), caption: 'Printed element sections.' },
      { src: build('81488845967__763e6c0b-e211-41cd-8851-8591d55a16e5'), caption: 'A failed test print.' },
      { src: build('81488855179__4dc4e2db-f958-4b48-bddb-d6920d9b810a'), caption: 'More of the print failures it took to get there.' },
    ],
  },
  {
    id: 'fit',
    n: 'B2',
    when: 'Nov 10',
    title: 'Test the fit',
    body: 'A mock-up of one side checked spacing and rod alignment before anything was bonded. An outer plate was laser cut on Nov 10 to check its angles and connections.',
    photos: [
      { src: build('img_1147'), caption: 'Test assembly.' },
      { src: build('img_3402'), caption: 'Mock-up of one side of the final assembly.' },
      { src: build('img_3796'), caption: 'Checking the printed parts on the aluminum rods.' },
    ],
  },
  {
    id: 'waterjet',
    n: 'B3',
    when: 'Nov 17 – 24',
    title: 'Waterjet the ribs',
    body: 'The rib file was set up for the waterjet on Nov 17. The first run on Nov 19 used the wrong material, so the ribs were cut again on the correct material on Nov 24.',
    photos: [
      { src: build('img_1201'), caption: 'The team at the waterjet.' },
      { src: build('img_1202'), caption: 'Running the cut.' },
      { src: build('img_3711'), caption: 'Finished aluminum ribs.' },
    ],
  },
  {
    id: 'rods',
    n: 'B4',
    when: 'Nov 30',
    title: 'Deburr ribs, thread rods',
    body: 'The cut ribs were deburred. Aluminum rod was cut to the lengths specified by the SolidWorks file and threaded with a die in a vise. Every element section and rib slides onto these rods, like meat on a kebab.',
    photos: [
      { src: build('img_1228'), caption: 'Cutting rod into assembly inserts.' },
      { src: build('img_3776'), caption: 'Threading a rod with a die in the vise.' },
    ],
  },
  {
    id: 'stack',
    n: 'B5',
    when: 'Nov 30 – Dec 1',
    title: 'Stack and bond',
    body: 'Each small element is three printed pieces with aluminum ribs between them. Sections and ribs were first JB Welded together on the threaded rods, then the stack was compacted in clamps while it cured. Only once the bond had set did any fiberglass go on. All the individual elements were finished on Dec 1.',
    photos: [
      { src: build('img_3777'), caption: 'Ribs and printed sections before compaction.' },
      { src: build('img_3779'), caption: 'Compacting the stack in clamps while the JB Weld cures.' },
      { src: build('img_1226'), caption: 'Bonded element sections clamped up.' },
      { src: build('img_1233'), caption: 'The M section coming together.' },
      { src: build('img_3512'), caption: 'The M-bow, bonded and ready for layup.' },
    ],
  },
  {
    id: 'layup',
    n: 'B6',
    when: 'Dec 1 – 3',
    title: 'Fiberglass wet layup',
    body: 'Fiberglass replaced the carbon fiber the sponsor couldn’t supply. Over three days in the fume hood, each subassembly was wet with resin and wrapped in two layers of fiberglass cloth, then trimmed once cured. The bright print colors show through the glass.',
    photos: [
      { src: build('img_3514'), caption: 'Sizing the fiberglass before it is wet out.' },
      { src: build('img_3515'), caption: 'Resin onto the bonded secondary element.' },
      { src: build('img_3517-1'), caption: 'Cloth onto a wet secondary element.' },
      { src: build('img_3522'), caption: 'Working the wet layup.' },
      { src: build('img_1235'), caption: 'Wetting out the cloth.' },
      { src: build('img_1237'), caption: 'Layup in the fume hood.' },
      { src: build('img_1240'), caption: 'Trimming excess cloth.' },
      { src: build('81794485825__346279d9-1a79-463c-b232-fb231f6e871f'), caption: 'Wrapped secondary and tertiary elements.' },
      { src: build('img_3828'), caption: 'The M-bow and primary elements after layup.' },
    ],
  },
  {
    id: 'endplates',
    n: 'B7',
    when: 'Dec 2 – 3',
    title: 'Acrylic outer plates',
    body: 'On Dec 2 the team learned the ordered outer plates would not arrive in time. On Dec 3 acrylic was cut to size and drilled for the rods. It was bent evenly into a gentle curve at one end with a heat gun, and extra fiberglass was added to the plates.',
    photos: [
      { src: build('img_3826'), caption: 'Drilling the acrylic outer plate for the rods.' },
      { src: build('img_3831'), caption: 'Extra fiberglass onto the outer plates.' },
    ],
  },
  {
    id: 'assemble',
    n: 'B8',
    when: 'Dec 4 – 7',
    title: 'Final assembly',
    body: 'On Dec 4 the primary elements were clamped to the center and inner walls so everything cured in alignment. Final assembly followed on Dec 7.',
    photos: [
      { src: build('img_3844'), caption: 'The final bond, clamped to hold alignment while it cures.' },
      { src: build('img_1248'), caption: 'The finished subassemblies.' },
      { src: build('img_3913'), caption: 'Done, at the fume hood.' },
    ],
  },
]

/* Manufacturing improvements: what the team would change next time, after the build steps and before paint. */
export const improvements: string[] = [
  'Use thicker fiberglass cloth. Ours was 1 mm thin, so it was prone to separating and sensitive to tearing while the epoxy went on.',
  'Use vacuum bags, which would improve the surface finish, increase the bond and make sanding faster.',
  'Use the resin for brush application, and the epoxy only if it is applied with a metal roller over thicker fiberglass sheets. The epoxy was too tacky for our thin cloth and brush application.',
  'Dedicate more time to sanding, with a proper orbital sander. The one we had access to needed a new backing pad.',
]

/* Paint: its own chapter after the photo wheel (spray-can reveal in the page). */
export const paintStep: BuildStep = {
  id: 'paint',
  n: 'B9',
  when: 'Dec 7',
  title: 'Paint',
  body: 'Until paint, the bright print colors still showed through the glass. The wing went back into the fume hood on Dec 7 and was sprayed with Rust-Oleum 2X Ultra Cover paint and primer.',
  photos: [
    { src: build('paint_1275'), caption: 'Before paint: the wrapped wing, print colors still showing through the glass.' },
    { src: build('paint_1279'), caption: 'Spraying in the fume hood with Rust-Oleum 2X Ultra Cover paint and primer.' },
    { src: build('paint_1276'), caption: 'A coat going on in the fume hood.' },
  ],
}

/* The finished, painted wing: shown under the paint card. */
export const paintFinished: BuildStep['photos'] = [
  { src: build('paint_3965'), caption: 'The finished wing, gloss black, from the front.' },
  { src: build('paint_3955'), caption: 'Three-quarter view: the endplate and all three elements.' },
  { src: build('paint_3984'), caption: 'From the other side, showing the dip of the center section.' },
  { src: build('paint_3949'), caption: 'Head-on, on its stand.' },
  { src: build('paint_1281'), caption: 'The painted wing back in the lab.' },
]

/*
 * FEA read-outs for the Structure check card (stage 07). From the team's
 * SolidWorks study "no skin (-half-)": the sectioned half wing, no fiberglass
 * skin, fixed at the inner wall. Plate material per the ME473 deck (SolidWorks
 * 6061-T6, 276 MPa yield). Every print is PETG; its strength is the tensile
 * strength across print layers (the weakest direction) from Bambu Lab's PETG
 * Basic data sheet (V2: 48 ± 5 MPa in X-Y, 39 ± 3 MPa in Z).
 */
export const fea = {
  intro: 'SolidWorks static study of the sectioned half wing, no fiberglass skin, fixed at the inner wall.',
  earlier: 'The May 18 study, with the three foils as one body and a carbon skin, gave 30 MPa and 7 mm.',
  stats: [
    { label: 'Peak von Mises', value: '52.8', unit: 'MPa', note: 'at one rod hole', hot: true },
    { label: 'Typical', value: '<5', unit: 'MPa', note: 'elements and plates' },
    { label: 'Max deflection', value: '3.3', unit: 'mm', note: 'endplate top corner' },
  ],
  /* von Mises against each material's yield strength */
  materials: [
    { name: 'Aluminum 6061-T6', where: 'Endplates and dividers', peak: 52.77, peakNote: 'rod hole, fixed wall', strength: 276, strengthNote: 'yield' },
    { name: 'PETG', where: 'All printed sections', peak: 11.75, peakNote: 'highest probe', strength: 39, strengthNote: 'across layers' },
  ],
  mesh: [
    ['Mesher', 'Blended curvature-based, solid'],
    ['Elements', '293,528'],
    ['Nodes', '563,978'],
    ['Element size', '15 mm → 0.75 mm'],
    ['Quality', 'High, 16 Jacobian points'],
    ['Aspect ratio', '80.6% under 3 · 2.21% over 10'],
    ['Distorted', '1,604 elements (0.55%)'],
  ] as [string, string][],
  call: 'The stress stays local and the wing barely moves. Cleared for fall detailing.',
}

/* What the team was given to spend on the build (confirmed by the user). */
export const budget = 500

/* Bill of materials: what the build cost, item by item. */
export interface BomItem {
  item: string
  supplier: string
  qty: number
  unit: number
}

export const bom: BomItem[] = [
  { item: 'Fiberglass cloth, 1 oz, 10 yd', supplier: 'Natl. Balsa', qty: 2, unit: 54.99 },
  { item: 'Bob Smith epoxy, 13 oz', supplier: 'Natl. Balsa', qty: 2, unit: 44.99 },
  { item: 'J-B Weld fiberglass resin', supplier: 'Home Depot', qty: 2, unit: 29.98 },
  { item: 'J-B Weld Cold Weld epoxy', supplier: 'Home Depot', qty: 3, unit: 7.68 },
  { item: 'Aluminum rod, 1/4 in × 3 ft', supplier: 'Home Depot', qty: 12, unit: 6.5 },
  { item: '3M Max Strength spray', supplier: 'Lowe’s', qty: 1, unit: 18.98 },
  { item: 'Drill bit, 9/32 in', supplier: 'Lowe’s', qty: 1, unit: 5.98 },
  { item: 'Aluminum sheet, 36 × 36 × 1/8 in', supplier: 'Amazon', qty: 1, unit: 97.0 },
]

/* Tape across the finished wing: it measures to the CAD (left pane of the CAD vs. as-built wipe). */
export const measured = { src: build('measure_3924'), caption: 'Tape across the finished wing: it measures out to the CAD dimensions.' }

export const videos = {
  iso: '/media/video/SD_Assem_10_31_ISO.mp4',
  front: '/media/video/SD_Assem_FRONT_10_31.mp4',
}
