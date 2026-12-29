/** Reviewed software and adapter identities, independent of installed capabilities. @module */
import type { SkillCenterKey } from './locales.ts'

/** Published source classification; none implies installation or PAIR validation. */
export type ConnectorSourceKind = 'planned' | 'community-mcp' | 'collection' | 'official-mcp' | 'official-framework'
/** Localized directory ids are derived from the owning dictionary. */
type ConnectorId = Extract<SkillCenterKey, `connector.${string}.name`> extends `connector.${infer Id}.name` ? Id : never
/** One reviewed directory reference; execution remains with Skill Center's real installation owner. */
export interface ConnectorIdentity {
  id: ConnectorId
  brand: string
  marks?: readonly string[]
  markTone?: 'dark'
  fallbackLabel?: string
  artworkKind: 'product' | 'vendor' | 'project' | 'illustration' | 'family' | 'bundle' | 'text' | 'generic'
  source: string
  kind: ConnectorSourceKind
  professional: boolean
  legacy?: boolean
  reviewedOn: string
  author?: string
  sourceOwner?: string
  sourceRef?: string
  licenseKey?: SkillCenterKey
  requirements?: readonly SkillCenterKey[]
  examples?: readonly SkillCenterKey[]
  upstreamStatus?: SkillCenterKey
  related?: readonly { name: string; kind: 'skills'; url: string }[]
}

/** Locale-owned source labels do not report connection readiness. */
export const CONNECTOR_SOURCE_LABELS = {
  planned: 'connectorPlanned', 'community-mcp': 'communityMcp', collection: 'connectorCollection',
  'official-mcp': 'officialMcp', 'official-framework': 'officialFramework',
} as const satisfies Record<ConnectorSourceKind, SkillCenterKey>

/** Reviewed references: the shared 28-entry catalog plus the retained native Zuken identity. */
export const CONNECTOR_IDENTITIES: readonly ConnectorIdentity[] = [
  {
    'id': 'github',
    'brand': 'GitHub',
    'marks': [
      'github.svg',
    ],
    'source': 'https://brand.github.com/foundations/logo',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'teams',
    'brand': 'Microsoft',
    'marks': [
      'teams.svg',
    ],
    'source': 'https://www.microsoft.com/en-us/microsoft-365/products-apps-services',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'outlook',
    'brand': 'Microsoft',
    'marks': [
      'outlook.svg',
    ],
    'source': 'https://www.microsoft.com/en-us/microsoft-365/products-apps-services',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'sharepoint',
    'brand': 'Microsoft',
    'marks': [
      'sharepoint.svg',
    ],
    'source': 'https://www.microsoft.com/en-us/microsoft-365/sharepoint/collaboration',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'confluence',
    'brand': 'Atlassian',
    'marks': [
      'confluence.svg',
    ],
    'source': 'https://atlassian.design/foundations/logos',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'creo',
    'brand': 'PTC',
    'marks': [
      'creo.svg',
    ],
    'source': 'https://www.ptc.com/en/brand-guide/logos/creo',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'kicad',
    'brand': 'KiCad',
    'marks': [
      'kicad.png',
    ],
    'source': 'https://www.kicad.org/about/kicad/',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'rvs',
    'brand': 'PTC',
    'marks': [
      'ptc.svg',
    ],
    'source': 'https://www.ptc.com/en/brand-guide/logos/ptc',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'tessy',
    'brand': 'Razorcat',
    'marks': [
      'tessy.svg',
    ],
    'source': 'https://www.razorcat.com/en/product-tessy.html',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'vector',
    'brand': 'Vector',
    'marks': [
      'vector.svg',
    ],
    'source': 'https://www.vector.com/en/',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'zuken',
    'brand': 'Zuken',
    'source': 'https://www.zuken.com/',
    'kind': 'planned',
    'artworkKind': 'generic',
    'professional': false,
    'legacy': true,
    'reviewedOn': '2026-10-30',
  },
  {
    'id': 'cae-abaqus',
    'brand': 'SIMULIA',
    'marks': [
      'simulia-mark.png',
    ],
    'artworkKind': 'generic',
    'markTone': 'dark',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Abaqus',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-abaqus.requirement0',
      'connector.cae-abaqus.requirement1',
      'connector.cae-abaqus.requirement2',
    ],
    'examples': [
      'connector.cae-abaqus.example0',
    ],
    'upstreamStatus': 'connector.cae-abaqus.upstream',
  },
  {
    'id': 'cae-ansa',
    'brand': 'BETA CAE Systems',
    'marks': [
      'ansa.svg',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/ANSA',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-ansa.requirement0',
      'connector.cae-ansa.requirement1',
      'connector.cae-ansa.requirement2',
    ],
    'examples': [
      'connector.cae-ansa.example0',
    ],
    'upstreamStatus': 'connector.cae-ansa.upstream',
  },
  {
    'id': 'cae-fluent',
    'brand': 'Ansys',
    'marks': [
      'ansys.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Ansys/Fluent%20MCP',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-fluent.requirement0',
      'connector.cae-fluent.requirement1',
      'connector.cae-fluent.requirement2',
    ],
    'examples': [
      'connector.cae-fluent.example0',
    ],
    'upstreamStatus': 'connector.cae-fluent.upstream',
  },
  {
    'id': 'cae-mechanical',
    'brand': 'Ansys',
    'marks': [
      'ansys.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Ansys/Workbench%20MCP',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-mechanical.requirement0',
      'connector.cae-mechanical.requirement1',
      'connector.cae-mechanical.requirement2',
    ],
    'examples': [
      'connector.cae-mechanical.example0',
    ],
    'upstreamStatus': 'connector.cae-mechanical.upstream',
  },
  {
    'id': 'cae-aedt',
    'brand': 'Ansys',
    'marks': [
      'ansys.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Ansys/AEDT%20MCP',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-aedt.requirement0',
      'connector.cae-aedt.requirement1',
      'connector.cae-aedt.requirement2',
    ],
    'examples': [
      'connector.cae-aedt.example0',
    ],
    'upstreamStatus': 'connector.cae-aedt.upstream',
  },
  {
    'id': 'cae-comsol',
    'brand': 'COMSOL',
    'marks': [
      'comsol.ico',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/COMSOL',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-comsol.requirement0',
      'connector.cae-comsol.requirement1',
      'connector.cae-comsol.requirement2',
    ],
    'examples': [
      'connector.cae-comsol.example0',
    ],
    'upstreamStatus': 'connector.cae-comsol.upstream',
  },
  {
    'id': 'cae-cst',
    'brand': 'SIMULIA',
    'marks': [
      'simulia-mark.png',
    ],
    'artworkKind': 'generic',
    'markTone': 'dark',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/CST',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-cst.requirement0',
      'connector.cae-cst.requirement1',
      'connector.cae-cst.requirement2',
    ],
    'examples': [
      'connector.cae-cst.example0',
    ],
    'upstreamStatus': 'connector.cae-cst.upstream',
  },
  {
    'id': 'cae-hyperworks',
    'brand': 'Altair',
    'marks': [
      'hyperworks-icon.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/HyperWorks',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-hyperworks.requirement0',
      'connector.cae-hyperworks.requirement1',
      'connector.cae-hyperworks.requirement2',
    ],
    'examples': [
      'connector.cae-hyperworks.example0',
    ],
    'upstreamStatus': 'connector.cae-hyperworks.upstream',
  },
  {
    'id': 'cae-calculix',
    'brand': 'CalculiX',
    'marks': [],
    'artworkKind': 'text',
    'fallbackLabel': 'CCX',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/CalculiX',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-calculix.requirement0',
      'connector.cae-calculix.requirement1',
    ],
    'examples': [
      'connector.cae-calculix.example0',
    ],
    'upstreamStatus': 'connector.cae-calculix.upstream',
  },
  {
    'id': 'cae-lammps',
    'brand': 'LAMMPS',
    'marks': [
      'lammps.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/LAMMPS',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-lammps.requirement0',
      'connector.cae-lammps.requirement1',
    ],
    'examples': [
      'connector.cae-lammps.example0',
    ],
    'upstreamStatus': 'connector.cae-lammps.upstream',
  },
  {
    'id': 'cae-ovito',
    'brand': 'OVITO',
    'marks': [
      'ovito.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/OVITO',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-ovito.requirement0',
      'connector.cae-ovito.requirement1',
    ],
    'examples': [
      'connector.cae-ovito.example0',
    ],
    'upstreamStatus': 'connector.cae-ovito.upstream',
  },
  {
    'id': 'cae-fep',
    'brand': 'FreeCAD / Elmer / ParaView',
    'marks': [
      'freecad.svg',
      'elmer.png',
      'paraview.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/FEP-Agent-Hub',
    'kind': 'collection',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-fep.requirement0',
      'connector.cae-fep.requirement1',
      'connector.cae-fep.requirement2',
    ],
    'examples': [
      'connector.cae-fep.example0',
    ],
    'upstreamStatus': 'connector.cae-fep.upstream',
  },
  {
    'id': 'cae-pyansys',
    'brand': 'PyAnsys / Ansys',
    'marks': [
      'pyansys.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Ansys/PyAnsys',
    'kind': 'collection',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-pyansys.requirement0',
      'connector.cae-pyansys.requirement1',
      'connector.cae-pyansys.requirement2',
    ],
    'examples': [
      'connector.cae-pyansys.example0',
    ],
    'upstreamStatus': 'connector.cae-pyansys.upstream',
  },
  {
    'id': 'cae-adams',
    'brand': 'Hexagon',
    'marks': [
      'adams.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Adams',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-adams.requirement0',
      'connector.cae-adams.requirement1',
      'connector.cae-adams.requirement2',
    ],
    'examples': [
      'connector.cae-adams.example0',
    ],
    'upstreamStatus': 'connector.cae-adams.upstream',
  },
  {
    'id': 'cae-peridigm',
    'brand': 'Sandia',
    'marks': [
      'peridigm.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/Cai-aa/CAE-Agent-Hub/tree/56705e07ce/MCP/Peridigm',
    'kind': 'community-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'author': 'PAIR Team',
    'sourceOwner': 'Cai-aa/CAE-Agent-Hub',
    'sourceRef': '56705e07ce',
    'licenseKey': 'caeLicence',
    'requirements': [
      'connector.cae-peridigm.requirement0',
      'connector.cae-peridigm.requirement1',
      'connector.cae-peridigm.requirement2',
    ],
    'examples': [
      'connector.cae-peridigm.example0',
    ],
    'upstreamStatus': 'connector.cae-peridigm.upstream',
  },
  {
    'id': 'enterprise-architect',
    'sourceRef': '3.0.7',
    'brand': 'Sparx Systems Japan',
    'marks': [
      'enterprise-architect.ico',
    ],
    'artworkKind': 'generic',
    'source': 'https://www.sparxsystems.jp/en/MCP/',
    'kind': 'official-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'sourceOwner': 'Sparx Systems Japan',
    'requirements': [
      'connector.enterprise-architect.requirement0',
      'connector.enterprise-architect.requirement1',
      'connector.enterprise-architect.requirement2',
      'connector.enterprise-architect.requirement3',
      'connector.enterprise-architect.requirement4',
    ],
    'examples': [
      'connector.enterprise-architect.example0',
      'connector.enterprise-architect.example1',
    ],
    'upstreamStatus': 'connector.enterprise-architect.upstream',
    'related': [],
  },
  {
    'id': 'matlab-mcp',
    'brand': 'MathWorks',
    'marks': [
      'matlab.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/matlab/matlab-mcp-server',
    'kind': 'official-mcp',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'sourceOwner': 'MathWorks',
    'requirements': [
      'connector.matlab-mcp.requirement0',
      'connector.matlab-mcp.requirement1',
      'connector.matlab-mcp.requirement2',
      'connector.matlab-mcp.requirement3',
    ],
    'examples': [
      'connector.matlab-mcp.example0',
      'connector.matlab-mcp.example1',
    ],
    'upstreamStatus': 'connector.matlab-mcp.upstream',
    'related': [
      {
        'name': 'MATLAB Agentic Toolkit',
        'kind': 'skills',
        'url': 'https://github.com/matlab/matlab-agentic-toolkit',
      },
      {
        'name': 'Simulink Agentic Toolkit',
        'kind': 'skills',
        'url': 'https://github.com/matlab/simulink-agentic-toolkit',
      },
    ],
  },
  {
    'id': 'matlab-production-server',
    'brand': 'MathWorks',
    'marks': [
      'matlab.png',
    ],
    'artworkKind': 'generic',
    'source': 'https://github.com/matlab/mcp-framework-matlab-production-server',
    'kind': 'official-framework',
    'professional': true,
    'reviewedOn': '2026-10-30',
    'sourceOwner': 'MathWorks',
    'requirements': [
      'connector.matlab-production-server.requirement0',
      'connector.matlab-production-server.requirement1',
      'connector.matlab-production-server.requirement2',
      'connector.matlab-production-server.requirement3',
    ],
    'examples': [
      'connector.matlab-production-server.example0',
    ],
    'upstreamStatus': 'connector.matlab-production-server.upstream',
    'related': [],
  },
]
