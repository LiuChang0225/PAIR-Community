/** Curated tool-bound Skill identities using PAIR's approved connector artwork. @module */

/** Approved artwork and brand label for one explicitly known tool-bound Skill. */
export interface ToolArtwork {
  brand: string
  marks: readonly string[]
  tone?: 'dark' | undefined
}

interface KnownToolSkill extends ToolArtwork {
  ids: readonly string[]
  skillNames: readonly string[]
}

/** Exact published Skill identities; names and descriptions are never used for inference. */
export const KNOWN_TOOL_SKILLS: readonly KnownToolSkill[] = [
  {
    ids: ['cae-adams-evidence-mbd'], skillNames: ['adams-evidence-mbd'],
    brand: 'Adams', marks: ['adams.png'],
  },
  {
    ids: ['cae-aedt-evidence-electromagnetics'], skillNames: ['aedt-evidence-electromagnetics'],
    brand: 'Ansys', marks: ['ansys.png'],
  },
  {
    ids: ['cae-ansys-mechanical-evidence-structural', 'cae-ansys-structural-workbench', 'cae-run-fluent-autoclave'],
    skillNames: ['ansys-mechanical-evidence-structural', 'ansys-structural-workbench', 'run-fluent-autoclave'],
    brand: 'Ansys', marks: ['ansys.png'],
  },
  {
    ids: ['cae-composite-curing-simulation'], skillNames: ['composite-curing-simulation'],
    brand: 'Abaqus / SIMULIA', marks: ['simulia-mark.png'], tone: 'dark',
  },
  {
    ids: ['cae-comsol-motor-nvh-evidence'], skillNames: ['comsol-motor-nvh-evidence'],
    brand: 'COMSOL', marks: ['comsol.ico'],
  },
  {
    ids: ['cae-fep-agent-hub'], skillNames: ['fep-agent-hub'],
    brand: 'FreeCAD / Elmer / ParaView', marks: ['freecad.svg', 'elmer.png', 'paraview.png'],
  },
  {
    ids: ['cae-lammps-evidence-md'], skillNames: ['lammps-evidence-md'],
    brand: 'LAMMPS', marks: ['lammps.png'],
  },
  {
    ids: ['cae-ovito-evidence-postprocessing'], skillNames: ['ovito-evidence-postprocessing'],
    brand: 'OVITO', marks: ['ovito.png'],
  },
  {
    ids: ['cae-peridigm-evidence-fracture'], skillNames: ['peridigm-evidence-fracture'],
    brand: 'Peridigm', marks: ['peridigm.png'],
  },
]

/** Resolve an exact published Skill ID or an installed Skill name to approved tool artwork.
 * @param id - Content identity.
 * @param skillName - Parsed installed Skill name when available.
 * @returns Approved artwork, or undefined for generic and unknown Skills.
 */
export function toolArtworkFor(id: string, skillName?: string): ToolArtwork | undefined {
  const known = KNOWN_TOOL_SKILLS.find(entry => entry.ids.includes(id)
    || (skillName !== undefined && entry.skillNames.includes(skillName)))
  return known === undefined ? undefined : { brand: known.brand, marks: known.marks, tone: known.tone }
}
