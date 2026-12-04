/**
 * rex-defaults.ts
 *
 * Generic infrastructure for all commodity payload builders.
 * Defines CommodityDefaults interface, shared base defaults, and section builders
 * that accept a CommodityDefaults so each commodity can supply its own values.
 */

import { ExportDetails, ProductLines, PrintIndicator, LodgeRexPayload, OrderRexPayload, AmendRexPayload, ReplaceCertificatePayload, EuTransit, EuPlaceOfDestinationDetail, MeatProductLineDetails, Attachment } from 'src/interfaces';
import { randomExporterReference, futureDateISO, RexState, toIdentification } from 'src/helpers';
import { config } from 'src/config/environment';
import { PayloadOverrides, o } from './payload-overrides';
import { EuTransitOverrides, EuPlaceOfDestinationDetailOverrides } from './eu-transit-overrides';

// ─── Transport modes ──────────────────────────────────────────────────────────

export const TRANSPORT_MODE = {
  SEA: 'SEA',
  AIR: 'AIR',
} as const;

// ─── CommodityDefaults interface ──────────────────────────────────────────────

export interface CommodityDefaults {
  commodityType:        string;
  defaultProductType:   string;
  packType:             string;
  preservationType:     string;
  destinationCountry:   string;
  departureDaysFromNow: number;
  consigneeName:        string;
  consigneeAddress: {
    streetLine: string[];
    city:       string;
    state:      string;
    country:    string;
    postalCode: string;
  };
  consigneePhone:      string;
  transportMode:       string;
  voyageNumber:        string;
  vesselName:          string;
  shippingCompany:     string;
  loadingPort:         string;
  dischargePort:       string;
  netWeightKg:         string;
  outerPackQty:        string;
  printIndicator:      PrintIndicator;
  batchCode:           string;
  durabilityDaysStart: number;
  durabilityDaysEnd:   number;
  containerNumber:                 string;
  exporterPrefix:                  string;
  ownerExporterId:                 string;
  certificateRequiredClientGroup:  string;

  // ── Plant / Horticulture-specific (optional — omit for Grain, Meat, etc.) ──
  treatmentCode?: string;   // e.g. 'HT' = Heat Treatment, 'MB' = Methyl Bromide
  treatmentInfo?: string;   // human-readable treatment description
  farmCode?:      string;   // farm registration code on the product line

  // ── Meat-specific (optional — omit for other commodities) ──
  meatProductLineDetails?: MeatProductLineDetails;
}

// ─── Shared base defaults (overridden per commodity) ─────────────────────────

export const BASE_DEFAULTS: Omit<CommodityDefaults, 'commodityType' | 'defaultProductType' | 'packType' | 'preservationType' | 'exporterPrefix'> = {
  destinationCountry:   'SG',
  departureDaysFromNow: 5,
  consigneeName:        'ABC Importer Pte Ltd',
  consigneeAddress: {
    streetLine: ['123 Import Road', 'Suite 4B'],
    city:       'Singapore',
    state:      'Singapore',
    country:    'SG',
    postalCode: '123456',
  },
  consigneePhone:      '+6512345678',
  transportMode:       TRANSPORT_MODE.SEA,
  voyageNumber:        'V001',
  vesselName:          'MV Example',
  shippingCompany:     'Example Shipping Co',
  loadingPort:         'AUMEL',
  dischargePort:       'SGSIN',
  netWeightKg:         '500',
  outerPackQty:        '10',
  printIndicator:      PrintIndicator.Auto,
  batchCode:           'BATCH-001',
  durabilityDaysStart: 1,
  durabilityDaysEnd:   30,
  containerNumber:                'CONT-001',
  ownerExporterId:                config.ownerExporterId,
  certificateRequiredClientGroup: config.certificateRequiredClientGroup,
};

// ─── Generic section builders ─────────────────────────────────────────────────

function buildDefaultExportDetails(d: CommodityDefaults, overrides: PayloadOverrides): ExportDetails {
  const destinationCountry = o(d.destinationCountry, overrides.destinationCountry)!;

  return {
    commodityType:      d.commodityType,
    destinationCountry,
    departureDate:      o(futureDateISO(d.departureDaysFromNow), overrides.departureDate),
    exporterReference:  o(randomExporterReference(d.exporterPrefix), overrides.exporterReference),

    consigneeDetails: {
      consigneeName:        o(d.consigneeName,  overrides.consigneeName),
      consigneeAddress:     o(d.consigneeAddress, overrides.consigneeAddress),
      consigneePhoneNumber: o(d.consigneePhone, overrides.consigneePhone),
    },

    transportDetails: {
      transportMode:              o(d.transportMode,   overrides.transportMode),
      voyageOrFlightNumber:       o(d.voyageNumber,    overrides.voyageNumber),
      vesselName:                 o(d.vesselName,      overrides.vesselName),
      shippingCompany:            o(d.shippingCompany, overrides.shippingCompany),
      euPlaceOfDestinationDetail: overrides.euPlaceOfDestinationDetail,
    },

    loadingPorts:   { loadingPort:   [o(d.loadingPort,   overrides.loadingPort)!] },
    dischargePorts: { dischargePort: [o(d.dischargePort, overrides.dischargePort)!] },
    transitCountries: overrides.transitCountry
      ? { transitCountry: [overrides.transitCountry] }
      : undefined,

    importedProductFlag:                            'N',
    manufacturedTreatedPackagedLabelledInAustralia: 'Y',
  };
}

type AmendOverrides = PayloadOverrides & { amendmentReason?: string | null; submitAmendmentRequest?: string | null };
type ReplaceOverrides = PayloadOverrides & { reason?: string | null };

/** Wraps overrides.attachments into the {attachment: [...]} shape the SOAP payloads expect, or undefined if none given. */
function buildAttachments(overrides: PayloadOverrides): { attachment: Attachment[] } | undefined {
  return overrides.attachments ? { attachment: overrides.attachments } : undefined;
}

export function createCommodityBuilders(d: CommodityDefaults) {
  return {
    buildDefaultOrderPayload(overrides: PayloadOverrides = {}): OrderRexPayload {
      const transportMode = o(d.transportMode, overrides.transportMode)!;
      return {
        exportDetails: buildDefaultExportDetails(d, overrides),
        productLines:  buildDefaultProductLines(d, overrides, transportMode),
        attachments:   buildAttachments(overrides),
      };
    },

    buildDefaultLodgePayload(overrides: PayloadOverrides = {}): LodgeRexPayload {
      const transportMode  = o(d.transportMode,  overrides.transportMode)!;
      const printIndicator = o(d.printIndicator, overrides.printIndicator);
      return {
        payloadType:    'LODGE',
        exportDetails:  buildDefaultExportDetails(d, overrides),
        certificateDetails: {
          certificatePrintControls: { certificatePrintIndicator: printIndicator },
        },
        productLines:   buildDefaultProductLines(d, overrides, transportMode),
        attachments:    buildAttachments(overrides),
      };
    },

    buildDefaultAmendPayload(rexState: RexState, overrides: AmendOverrides = {}): AmendRexPayload {
      const transportMode  = o(d.transportMode,  overrides.transportMode)!;
      const printIndicator = o(d.printIndicator, overrides.printIndicator);
      return {
        identification:     toIdentification(rexState),
        exportDetails:      buildDefaultExportDetails(d, overrides),
        certificateDetails: {
          certificatePrintControls: { certificatePrintIndicator: printIndicator },
        },
        productLines:       buildDefaultProductLines(d, overrides, transportMode),
        attachments:        buildAttachments(overrides),
        amendmentReason:    o(undefined, overrides.amendmentReason)        ?? undefined,
        submitAmendmentRequest: o(undefined, overrides.submitAmendmentRequest) ?? undefined,
      };
    },

    buildDefaultReplacePayload(rexState: RexState, overrides: ReplaceOverrides = {}): ReplaceCertificatePayload {
      const transportMode  = o(d.transportMode,  overrides.transportMode)!;
      const printIndicator = o(d.printIndicator, overrides.printIndicator);
      return {
        reason: o('Certificate replacement', overrides.reason)!,
        rexDetails: {
          identification: {
            rexNumber:         rexState.rexNumber,
            lastAmendDateTime: rexState.lastAmendmentTimestamp,
          },
          exportDetails:      buildDefaultExportDetails(d, overrides),
          certificateDetails: {
            certificatePrintControls: { certificatePrintIndicator: printIndicator },
          },
          productLines:       buildDefaultProductLines(d, overrides, transportMode),
          attachments:        buildAttachments(overrides),
        },
      };
    },
  };
}

function buildDefaultProductLines(d: CommodityDefaults, overrides: PayloadOverrides, transportMode: string): ProductLines {
  // Escape hatch for tests whose line 1 differs too much from the commodity
  // defaults to build via the individual field overrides below — bypasses all
  // default-merging and uses the given ProductLine as line 1 verbatim.
  if (overrides.productLineOverride) {
    return {
      productLine: [overrides.productLineOverride, ...(overrides.additionalProductLines ?? [])],
    };
  }

  const productType = o(d.defaultProductType, overrides.productType)!;
  const packType    = o(d.packType,           overrides.packType)!;

  // Containers are mandatory for SEA, not required for AIR
  const containers = transportMode === TRANSPORT_MODE.SEA
    ? { container: [{ containerNumber: o(d.containerNumber, overrides.containerNumber)! }] }
    : undefined;

  // Treatments are plant/horticulture-specific — only included when treatmentCode is set
  const treatments = d.treatmentCode
    ? { treatmentType: [{ treatmentCode: d.treatmentCode, treatmentStartDate: futureDateISO(1), treatmentInformation: d.treatmentInfo ?? '' }] }
    : undefined;

  const defaultLine = {
    lineNumber: '1',
    productDetails: {
      productType,
      packType,
      preservationType: o(d.preservationType,  overrides.preservationType)!,
      netMetricWeight:  { value: o(d.netWeightKg, overrides.netWeightKg)!, unit: 'KG' },
      outerProductPackaging: {
        quantity: { value: o(d.outerPackQty, overrides.outerPackQty)!, packageType: packType },
      },
      farmCode: d.farmCode,   // plant-specific — undefined for Grain, Meat
    },
    containers,
    treatments,              // plant-specific — undefined for Grain, Meat
    meatProductLineDetails: d.meatProductLineDetails,
    batchCode:           o(d.batchCode, overrides.batchCode),
    durabilityStartDate: o(futureDateISO(d.durabilityDaysStart), overrides.durabilityStartDate),
    durabilityEndDate:   o(futureDateISO(d.durabilityDaysEnd),   overrides.durabilityEndDate),
  };

  return {
    productLine: [defaultLine, ...(overrides.additionalProductLines ?? [])],
  };
}

// ─── EU Transit builder ───────────────────────────────────────────────────────

export function buildDefaultEuTransit(overrides: EuTransitOverrides = {}): EuTransit {
  return {
    personResponsible: {
      address: overrides.personAddress ?? {
        streetLine: ['10 Transit Way'],
        city:       'Rotterdam',
        country:    'NL',
        postalCode: '3011',
      },
      firstName:   overrides.personFirstName ?? 'Jan',
      lastName:    overrides.personLastName  ?? 'de Vries',
      phoneNumber: overrides.personPhone     ?? '+31101234567',
    },
    placeOfDestinationDetails: {
      name: overrides.placeName ?? 'EU Distribution Hub',
      address: overrides.placeAddress ?? {
        streetLine: ['25 Destination Blvd'],
        city:       'Hamburg',
        country:    'DE',
        postalCode: '20095',
      },
      phoneNumber:         overrides.placePhone          ?? '+494012345678',
      approvalNumber:      overrides.approvalNumber      ?? 'DE-APR-001',
      transitLocationType: overrides.transitLocationType ?? 'WAREHOUSE',
    },
  };
}

// ─── EU Place of Destination Detail builder ───────────────────────────────────

export function buildDefaultEuPlaceOfDestinationDetail(
  overrides: EuPlaceOfDestinationDetailOverrides = {},
): EuPlaceOfDestinationDetail {
  return {
    name: overrides.name ?? 'EU Distribution Hub',
    address: overrides.address ?? {
      streetLine: ['25 Destination Blvd'],
      city:       'Hamburg',
      country:    'DE',
      postalCode: '20095',
    },
    approvalNumber: overrides.approvalNumber ?? 'DE-APR-001',
  };
}
