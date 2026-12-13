/**
 * Universal Provenance & Data Confidence Layer
 * Live Data Integration Plan — Phase 1 Implementation
 * 
 * Tracks source, fetch timestamp, legal code reference, and visual confidence tier
 * for every parameter across all 7 Land Intelligence modules.
 */

export const CONFIDENCE_LEVELS = {
  VERIFIED: {
    key: 'VERIFIED',
    label: 'Verified',
    color: '#16a34a',
    bg: 'rgba(22, 163, 74, 0.14)',
    border: 'rgba(22, 163, 74, 0.40)',
    description: 'Confirmed against an uploaded document, site test, or digital verification key'
  },
  CERTIFIED: {
    key: 'CERTIFIED',
    label: 'Verified',
    color: '#16a34a',
    bg: 'rgba(22, 163, 74, 0.14)',
    border: 'rgba(22, 163, 74, 0.40)',
    description: 'Confirmed against an available source, QR code, or 16-digit verification key'
  },
  OFFICIAL_SOURCE: {
    key: 'OFFICIAL_SOURCE',
    label: 'Official Source',
    color: '#0284c7',
    bg: 'rgba(2, 132, 199, 0.14)',
    border: 'rgba(2, 132, 199, 0.40)',
    description: 'Obtained from an identified government portal or gazetted regulation (UDCPR, IGR ASR, AAI)'
  },
  SOURCED: {
    key: 'SOURCED',
    label: 'Sourced',
    color: '#2563eb',
    bg: 'rgba(37, 99, 235, 0.12)',
    border: 'rgba(37, 99, 235, 0.35)',
    description: 'Obtained from an identifiable external database or GIS survey'
  },
  ESTIMATED: {
    key: 'ESTIMATED',
    label: 'Estimated',
    color: '#6b7280',
    bg: 'rgba(107, 114, 128, 0.14)',
    border: 'rgba(107, 114, 128, 0.38)',
    description: 'Calculated using industry benchmarks, assumptions, or user-editable parameters'
  },
  INFERRED: {
    key: 'INFERRED',
    label: 'Inferred',
    color: '#d97706',
    bg: 'rgba(217, 119, 6, 0.14)',
    border: 'rgba(217, 119, 6, 0.38)',
    description: 'Derived algorithmically from spatial proximity, road width, or regional baseline'
  },
  PENDING: {
    key: 'PENDING',
    label: 'Pending',
    color: '#dc2626',
    bg: 'rgba(220, 38, 38, 0.12)',
    border: 'rgba(220, 38, 38, 0.35)',
    description: 'Site-specific data unavailable or awaiting physical investigation / document verification'
  }
};

/**
 * Creates a standardized provenance object
 */
export function createProvenance({
  source,
  asOfDate = 'Dec 2026',
  confidence = 'SOURCED',
  legalReference = '',
  verificationCode = '',
  formula = '',
  notes = ''
}) {
  const confTier = CONFIDENCE_LEVELS[confidence] || CONFIDENCE_LEVELS.SOURCED;
  return {
    source,
    asOfDate,
    confidence: confTier.key,
    confidenceLabel: confTier.label,
    color: confTier.color,
    bg: confTier.bg,
    border: confTier.border,
    legalReference,
    verificationCode,
    formula,
    notes,
    timestamp: new Date().toISOString()
  };
}

/**
 * Renders an inline visual provenance pill HTML string
 */
export function renderProvenanceBadge(prov, compact = false) {
  if (!prov) return '';
  const conf = CONFIDENCE_LEVELS[prov.confidence] || CONFIDENCE_LEVELS.SOURCED;
  const titleParts = [
    `Status: ${conf.label}`,
    prov.source ? `Source: ${prov.source}` : '',
    prov.asOfDate ? `Updated: ${prov.asOfDate}` : '',
    prov.formula ? `Formula: ${prov.formula}` : '',
    conf.description
  ].filter(Boolean).join(' · ');

  return `
    <span class="prov-pill" style="--prov-color: ${conf.color}; --prov-bg: ${conf.bg}; --prov-border: ${conf.border};" title="${titleParts.replace(/"/g, '&quot;')}">
      <span class="prov-dot"></span>
      <span class="prov-text">${conf.label}</span>
      ${!compact && prov.asOfDate ? `<span class="prov-date" style="opacity:0.75;font-weight:500;">· ${prov.asOfDate}</span>` : ''}
      ${prov.verificationCode ? `<span class="prov-code">#${prov.verificationCode.slice(-6)}</span>` : ''}
    </span>
  `;
}
