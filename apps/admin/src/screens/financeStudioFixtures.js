// Synthetic source-test fixtures generated from Codex preview commit 84553fb7a0ba68b47fdc08c54a3986c7f4ba151c.
// These are not approved rates, live quotes, verified participants, or revenue records.
export const PREVIEW_FIXTURES = Object.freeze([
  {
    "id": "ride",
    "label": "Passenger ride · peak fixture",
    "description": "1.5 km test case with peak scenario; not a current fare or verified tariff.",
    "source": "backend/tests/finance-strategy-preview-v1.test.cjs · RIDE test",
    "policy": {
      "id": "FIN-C01-RIDE-PREVIEW",
      "version": 1,
      "status": "DRAFT",
      "domain": "RIDE",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "charges": {
        "baseFarePaise": 4000,
        "perKmPaise": 1000,
        "perMinutePaise": 0,
        "waitingPerMinutePaise": 0,
        "perKgPaise": 0,
        "commissionBps": 1500,
        "platformFeePaise": 500,
        "gatewayFeeBps": 200,
        "gatewayFixedPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "peakSurchargeBps": 2000,
        "adverseWeatherSurchargeBps": 1000,
        "maxSurchargeBps": 2000
      }
    },
    "request": {
      "domain": "RIDE",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "at": "2026-11-28T10:00:00Z",
      "serviceAmountPaise": 0,
      "distanceMeters": 1500,
      "durationMinutes": 0,
      "trustedSignals": true,
      "conditions": {
        "isPeak": true,
        "weatherSeverity": "SAFE"
      },
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 7600,
        "minPartnerShareBps": 8000
      }
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-C01-RIDE-PREVIEW",
      "policyVersion": 1,
      "domain": "RIDE",
      "currency": "INR",
      "parties": null,
      "product": null,
      "breakdown": {
        "serviceBasePaise": 0,
        "fixedPaise": 4000,
        "distancePaise": 1500,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 5500,
        "surchargePaise": 1100,
        "surgeBps": 2000,
        "supplierGrossPaise": 6600,
        "commissionPaise": 990,
        "platformFeePaise": 500,
        "gatewayCostPaise": 132,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 5610,
        "howdiMarginBeforeTaxPaise": 1358,
        "customerSubtotalBeforeTaxPaise": 7100
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "work",
    "label": "Work service · synthetic fixture",
    "description": "A source test input only; not a worker quote or configured commission.",
    "source": "backend/tests/finance-strategy-preview-v1.test.cjs · Works test",
    "policy": {
      "id": "FIN-C01-RIDE-PREVIEW",
      "version": 1,
      "status": "DRAFT",
      "domain": "WORK",
      "currency": "INR",
      "scope": {
        "countryCode": "IN"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "charges": {
        "baseFarePaise": 0,
        "commissionBps": 1000,
        "platformFeePaise": 500,
        "gatewayFeeBps": 200,
        "gatewayCostBearer": "PLATFORM"
      }
    },
    "request": {
      "domain": "WORK",
      "currency": "INR",
      "scope": {
        "countryCode": "IN"
      },
      "at": "2026-11-28T10:00:00Z",
      "serviceAmountPaise": 10000,
      "distanceMeters": 0,
      "durationMinutes": 0,
      "trustedSignals": true,
      "conditions": {
        "isPeak": false,
        "weatherSeverity": "SAFE"
      },
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 7600,
        "minPartnerShareBps": 8000
      }
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-C01-RIDE-PREVIEW",
      "policyVersion": 1,
      "domain": "WORK",
      "currency": "INR",
      "parties": null,
      "product": null,
      "breakdown": {
        "serviceBasePaise": 10000,
        "fixedPaise": 0,
        "distancePaise": 0,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 10000,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 10000,
        "commissionPaise": 1000,
        "platformFeePaise": 500,
        "gatewayCostPaise": 200,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 9000,
        "howdiMarginBeforeTaxPaise": 1300,
        "customerSubtotalBeforeTaxPaise": 10500
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "teacher-one-to-one",
    "label": "Teacher · 1:1 hourly class",
    "description": "Two teaching hours; teacher gross is separate from institution settlement ownership.",
    "source": "backend/tests/finance-strategy-preview-learn-move.test.cjs · Teacher 1:1 test",
    "policy": {
      "id": "FIN-PREVIEW-LEARN_CLASS",
      "version": 1,
      "status": "DRAFT",
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "product": {
        "kind": "TEACHER_1_TO_1",
        "billingUnit": "HOUR",
        "unitPricePaise": 6000
      },
      "parties": {
        "payer": {
          "kind": "GUARDIAN",
          "publicRef": "GUARDIAN-A"
        },
        "supplier": {
          "kind": "TEACHER",
          "publicRef": "TEACHER-A"
        },
        "settlementOwner": {
          "kind": "INSTITUTION",
          "publicRef": "SCHOOL-A"
        }
      },
      "payerPolicy": {
        "allowedPayerTypes": [
          "LEARNER",
          "GUARDIAN"
        ],
        "guardianRelationshipRequired": true
      },
      "cancellationPolicy": {
        "cancelCutoffMinutes": 60,
        "cancellationRefundBps": 5000,
        "reschedulingAllowed": true,
        "rescheduleCutoffMinutes": 120,
        "maxReschedules": 1
      },
      "charges": {
        "baseFarePaise": 0,
        "perKmPaise": 0,
        "perMinutePaise": 0,
        "waitingPerMinutePaise": 0,
        "perKgPaise": 0,
        "commissionBps": 1000,
        "platformFeePaise": 100,
        "gatewayFeeBps": 200,
        "gatewayFixedPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "peakSurchargeBps": 0,
        "adverseWeatherSurchargeBps": 0,
        "maxSurchargeBps": 0
      }
    },
    "request": {
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "at": "2026-11-28T10:00:00.000Z",
      "conditions": {
        "isPeak": false,
        "weatherSeverity": "SAFE"
      },
      "trustedSignals": true,
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 100000000,
        "minPartnerShareBps": 0,
        "maxPreTaxChargePaise": 100000000,
        "minSupplierShareBps": 0
      },
      "units": 2,
      "participantCount": 1
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-PREVIEW-LEARN_CLASS",
      "policyVersion": 1,
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "parties": {
        "payer": {
          "kind": "GUARDIAN",
          "publicRef": "GUARDIAN-A"
        },
        "supplier": {
          "kind": "TEACHER",
          "publicRef": "TEACHER-A"
        },
        "settlementOwner": {
          "kind": "INSTITUTION",
          "publicRef": "SCHOOL-A"
        }
      },
      "product": {
        "kind": "TEACHER_1_TO_1",
        "billingUnit": "HOUR",
        "units": 2,
        "participantCount": 1,
        "unitPricePaise": 6000,
        "payerPolicy": {
          "allowedPayerTypes": [
            "LEARNER",
            "GUARDIAN"
          ],
          "guardianRelationshipRequired": true,
          "authorization": "SERVER_RELATIONSHIP_CHECK_REQUIRED"
        },
        "cancellationPolicy": {
          "state": "PROPOSED",
          "cancelCutoffMinutes": 60,
          "cancellationRefundBps": 5000,
          "reschedulingAllowed": true,
          "rescheduleCutoffMinutes": 120,
          "maxReschedules": 1
        },
        "teacherGrossEarningsPaise": 12000,
        "proposedCommissionPaise": 1200,
        "teacherNetBeforeTaxPaise": 10800,
        "proposedHowdiMarginBeforeTaxPaise": 1060
      },
      "breakdown": {
        "serviceBasePaise": 12000,
        "fixedPaise": 0,
        "distancePaise": 0,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 12000,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 12000,
        "commissionPaise": 1200,
        "platformFeePaise": 100,
        "gatewayCostPaise": 240,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 10800,
        "howdiMarginBeforeTaxPaise": 1060,
        "customerSubtotalBeforeTaxPaise": 12100
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "teacher-group",
    "label": "Teacher · group class per session",
    "description": "Three sessions × one class rate. Participant count is context; it is not multiplied into the class price.",
    "source": "backend/tests/finance-strategy-preview-learn-move.test.cjs · Teacher group test",
    "policy": {
      "id": "FIN-PREVIEW-LEARN_CLASS",
      "version": 1,
      "status": "DRAFT",
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "product": {
        "kind": "TEACHER_GROUP_CLASS",
        "billingUnit": "SESSION",
        "unitPricePaise": 5000
      },
      "parties": {
        "payer": {
          "kind": "GUARDIAN",
          "publicRef": "GUARDIAN-A"
        },
        "supplier": {
          "kind": "TEACHER",
          "publicRef": "TEACHER-A"
        },
        "settlementOwner": {
          "kind": "INSTITUTION",
          "publicRef": "SCHOOL-A"
        }
      },
      "payerPolicy": {
        "allowedPayerTypes": [
          "LEARNER",
          "GUARDIAN"
        ],
        "guardianRelationshipRequired": true
      },
      "cancellationPolicy": {
        "cancelCutoffMinutes": 60,
        "cancellationRefundBps": 5000,
        "reschedulingAllowed": true,
        "rescheduleCutoffMinutes": 120,
        "maxReschedules": 1
      },
      "charges": {
        "baseFarePaise": 0,
        "perKmPaise": 0,
        "perMinutePaise": 0,
        "waitingPerMinutePaise": 0,
        "perKgPaise": 0,
        "commissionBps": 0,
        "platformFeePaise": 0,
        "gatewayFeeBps": 0,
        "gatewayFixedPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "peakSurchargeBps": 0,
        "adverseWeatherSurchargeBps": 0,
        "maxSurchargeBps": 0
      }
    },
    "request": {
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "at": "2026-11-28T10:00:00.000Z",
      "conditions": {
        "isPeak": false,
        "weatherSeverity": "SAFE"
      },
      "trustedSignals": true,
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 100000000,
        "minPartnerShareBps": 0,
        "maxPreTaxChargePaise": 100000000,
        "minSupplierShareBps": 0
      },
      "units": 3,
      "participantCount": 12
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-PREVIEW-LEARN_CLASS",
      "policyVersion": 1,
      "domain": "LEARN_CLASS",
      "currency": "INR",
      "parties": {
        "payer": {
          "kind": "GUARDIAN",
          "publicRef": "GUARDIAN-A"
        },
        "supplier": {
          "kind": "TEACHER",
          "publicRef": "TEACHER-A"
        },
        "settlementOwner": {
          "kind": "INSTITUTION",
          "publicRef": "SCHOOL-A"
        }
      },
      "product": {
        "kind": "TEACHER_GROUP_CLASS",
        "billingUnit": "SESSION",
        "units": 3,
        "participantCount": 12,
        "unitPricePaise": 5000,
        "payerPolicy": {
          "allowedPayerTypes": [
            "LEARNER",
            "GUARDIAN"
          ],
          "guardianRelationshipRequired": true,
          "authorization": "SERVER_RELATIONSHIP_CHECK_REQUIRED"
        },
        "cancellationPolicy": {
          "state": "PROPOSED",
          "cancelCutoffMinutes": 60,
          "cancellationRefundBps": 5000,
          "reschedulingAllowed": true,
          "rescheduleCutoffMinutes": 120,
          "maxReschedules": 1
        },
        "teacherGrossEarningsPaise": 15000,
        "proposedCommissionPaise": 0,
        "teacherNetBeforeTaxPaise": 15000,
        "proposedHowdiMarginBeforeTaxPaise": 0
      },
      "breakdown": {
        "serviceBasePaise": 15000,
        "fixedPaise": 0,
        "distancePaise": 0,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 15000,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 15000,
        "commissionPaise": 0,
        "platformFeePaise": 0,
        "gatewayCostPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 15000,
        "howdiMarginBeforeTaxPaise": 0,
        "customerSubtotalBeforeTaxPaise": 15000
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "move-freight",
    "label": "Move · goods freight",
    "description": "Base, distance, time, waiting and cargo-weight calculation from a source test fixture.",
    "source": "backend/tests/finance-strategy-preview-learn-move.test.cjs · Freight test",
    "policy": {
      "id": "FIN-PREVIEW-MOVE_FREIGHT",
      "version": 1,
      "status": "DRAFT",
      "domain": "MOVE_FREIGHT",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "product": {
        "kind": "GOODS_FREIGHT"
      },
      "parties": {
        "payer": {
          "kind": "SHIPPER",
          "publicRef": "SHIPPER-A"
        },
        "supplier": {
          "kind": "CARRIER",
          "publicRef": "CARRIER-A"
        },
        "settlementOwner": {
          "kind": "BUSINESS",
          "publicRef": "BUSINESS-A"
        }
      },
      "charges": {
        "baseFarePaise": 100,
        "perKmPaise": 10000,
        "perMinutePaise": 50,
        "waitingPerMinutePaise": 100,
        "perKgPaise": 1,
        "commissionBps": 0,
        "platformFeePaise": 0,
        "gatewayFeeBps": 0,
        "gatewayFixedPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "peakSurchargeBps": 0,
        "adverseWeatherSurchargeBps": 0,
        "maxSurchargeBps": 0
      }
    },
    "request": {
      "domain": "MOVE_FREIGHT",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "at": "2026-11-28T10:00:00.000Z",
      "conditions": {
        "isPeak": false,
        "weatherSeverity": "SAFE"
      },
      "trustedSignals": true,
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 100000000,
        "minPartnerShareBps": 0,
        "maxPreTaxChargePaise": 100000000,
        "minSupplierShareBps": 0
      },
      "distanceMeters": 1500,
      "durationMinutes": 30,
      "waitingMinutes": 5,
      "cargoWeightGrams": 500
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-PREVIEW-MOVE_FREIGHT",
      "policyVersion": 1,
      "domain": "MOVE_FREIGHT",
      "currency": "INR",
      "parties": {
        "payer": {
          "kind": "SHIPPER",
          "publicRef": "SHIPPER-A"
        },
        "supplier": {
          "kind": "CARRIER",
          "publicRef": "CARRIER-A"
        },
        "settlementOwner": {
          "kind": "BUSINESS",
          "publicRef": "BUSINESS-A"
        }
      },
      "product": {
        "kind": "GOODS_FREIGHT",
        "cargoWeightGrams": 500
      },
      "breakdown": {
        "serviceBasePaise": 0,
        "fixedPaise": 100,
        "distancePaise": 15000,
        "timePaise": 1500,
        "waitingPaise": 500,
        "weightPaise": 1,
        "serviceSubtotalPaise": 17101,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 17101,
        "commissionPaise": 0,
        "platformFeePaise": 0,
        "gatewayCostPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 17101,
        "howdiMarginBeforeTaxPaise": 0,
        "customerSubtotalBeforeTaxPaise": 17101
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "move-rental",
    "label": "Move · vehicle rental",
    "description": "Three-day fixture with excess mileage; deposit and possible damage cap are informational, separate, and not payable.",
    "source": "backend/tests/finance-strategy-preview-learn-move.test.cjs · Rental test",
    "policy": {
      "id": "FIN-PREVIEW-MOVE_RENTAL",
      "version": 1,
      "status": "DRAFT",
      "domain": "MOVE_RENTAL",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "product": {
        "kind": "VEHICLE_RENTAL",
        "billingUnit": "DAY",
        "unitPricePaise": 5000,
        "includedKmPerUnit": 100,
        "excessKmPaisePerKm": 200,
        "refundableDepositPaise": 5000,
        "potentialDamageLiabilityCapPaise": 20000
      },
      "parties": {
        "payer": {
          "kind": "SHIPPER",
          "publicRef": "SHIPPER-A"
        },
        "supplier": {
          "kind": "CARRIER",
          "publicRef": "CARRIER-A"
        },
        "settlementOwner": {
          "kind": "BUSINESS",
          "publicRef": "BUSINESS-A"
        }
      },
      "charges": {
        "baseFarePaise": 0,
        "perKmPaise": 0,
        "perMinutePaise": 0,
        "waitingPerMinutePaise": 0,
        "perKgPaise": 0,
        "commissionBps": 0,
        "platformFeePaise": 0,
        "gatewayFeeBps": 0,
        "gatewayFixedPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "peakSurchargeBps": 0,
        "adverseWeatherSurchargeBps": 0,
        "maxSurchargeBps": 0
      }
    },
    "request": {
      "domain": "MOVE_RENTAL",
      "currency": "INR",
      "scope": {
        "countryCode": "IN",
        "stateCode": "TG",
        "cityCode": "KHM"
      },
      "at": "2026-11-28T10:00:00.000Z",
      "conditions": {
        "isPeak": false,
        "weatherSeverity": "SAFE"
      },
      "trustedSignals": true,
      "regulatory": {
        "fromApprovedCatalog": true,
        "maxPreTaxFarePaise": 100000000,
        "minPartnerShareBps": 0,
        "maxPreTaxChargePaise": 100000000,
        "minSupplierShareBps": 0
      },
      "rentalUnits": 3,
      "distanceMeters": 350000
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "policyId": "FIN-PREVIEW-MOVE_RENTAL",
      "policyVersion": 1,
      "domain": "MOVE_RENTAL",
      "currency": "INR",
      "parties": {
        "payer": {
          "kind": "SHIPPER",
          "publicRef": "SHIPPER-A"
        },
        "supplier": {
          "kind": "CARRIER",
          "publicRef": "CARRIER-A"
        },
        "settlementOwner": {
          "kind": "BUSINESS",
          "publicRef": "BUSINESS-A"
        }
      },
      "product": {
        "kind": "VEHICLE_RENTAL",
        "billingUnit": "DAY",
        "rentalUnits": 3,
        "unitPricePaise": 5000,
        "rentalChargePaise": 15000,
        "includedKmPerUnit": 100,
        "includedAllowanceMeters": 300000,
        "actualDistanceMeters": 350000,
        "excessDistanceMeters": 50000,
        "excessKmPaisePerKm": 200,
        "excessChargePaise": 10000,
        "refundableDepositPaise": 5000,
        "potentialDamageLiabilityCapPaise": 20000,
        "depositIncludedInPricingSubtotal": false,
        "damageLiabilityCharged": false
      },
      "breakdown": {
        "serviceBasePaise": 25000,
        "fixedPaise": 0,
        "distancePaise": 0,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 25000,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 25000,
        "commissionPaise": 0,
        "platformFeePaise": 0,
        "gatewayCostPaise": 0,
        "gatewayCostBearer": "PLATFORM",
        "partnerNetBeforeTaxPaise": 25000,
        "howdiMarginBeforeTaxPaise": 0,
        "customerSubtotalBeforeTaxPaise": 25000
      },
      "notes": "Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  },
  {
    "id": "howdi-account-unconfigured-provider",
    "label": "HOWDI Member · provider cost unconfigured",
    "description": "Codex source-test DTO with provider costs deliberately unconfigured; null is unavailable, not zero.",
    "source": "backend/tests/finance-strategy-preview-revenue-domains.test.cjs · new commercial preview never invents provider cost or its bearer",
    "policy": {
      "id": "FIN-REVENUE-HOWDI_ACCOUNT",
      "version": 1,
      "status": "DRAFT",
      "domain": "HOWDI_ACCOUNT",
      "currency": "INR",
      "scope": { "countryCode": "IN" },
      "effectiveFrom": "2026-01-01T00:00:00.000Z",
      "product": { "kind": "ACCOUNT_PLAN", "planCode": "HOWDI_MEMBER", "monthlyPricePaise": 500, "yearlyPricePaise": 5000 },
      "parties": {
        "payer": { "kind": "CUSTOMER", "publicRef": "CUSTOMER-A" },
        "supplier": { "kind": "SERVICE_PROVIDER", "publicRef": "SUPPLIER-A" },
        "settlementOwner": { "kind": "BUSINESS", "publicRef": "BUSINESS-A" }
      },
      "charges": { "commissionBps": 0, "platformFeePaise": 0, "customerFeePaise": 0 }
    },
    "request": {
      "domain": "HOWDI_ACCOUNT",
      "currency": "INR",
      "scope": { "countryCode": "IN" },
      "at": "2026-11-28T10:00:00.000Z",
      "billingPeriod": "MONTHLY"
    },
    "preview": {
      "state": "PREVIEW_ONLY",
      "payable": false,
      "finalTotalPaise": null,
      "taxStatus": "LEGAL_TAX_PROFILE_REQUIRED",
      "paymentState": "NOT_STARTED",
      "settlementState": "NOT_EXECUTED",
      "policyId": "FIN-REVENUE-HOWDI_ACCOUNT",
      "policyVersion": 1,
      "domain": "HOWDI_ACCOUNT",
      "currency": "INR",
      "parties": {
        "payer": { "kind": "CUSTOMER", "publicRef": "CUSTOMER-A" },
        "supplier": { "kind": "SERVICE_PROVIDER", "publicRef": "SUPPLIER-A" },
        "settlementOwner": { "kind": "BUSINESS", "publicRef": "BUSINESS-A" }
      },
      "product": {
        "kind": "ACCOUNT_PLAN",
        "planCode": "HOWDI_MEMBER",
        "billingPeriod": "MONTHLY",
        "unitPricePaise": 500,
        "renewal": "NOT_EXECUTED",
        "entitlement": "NOT_ACTIVATED",
        "discountState": "UNCONFIGURED",
        "partnerEarningsState": "PROPOSED",
        "productCommercialState": "PREVIEW_ONLY"
      },
      "breakdown": {
        "serviceBasePaise": 500,
        "fixedPaise": 0,
        "distancePaise": 0,
        "timePaise": 0,
        "waitingPaise": 0,
        "weightPaise": 0,
        "serviceSubtotalPaise": 500,
        "surchargePaise": 0,
        "surgeBps": 0,
        "supplierGrossPaise": 500,
        "commissionPaise": 0,
        "platformCommissionPaise": 0,
        "commissionMode": "PERCENTAGE",
        "commissionRateBps": 0,
        "partnerGrossEarningsPaise": 500,
        "partnerNetBeforeTaxPaise": 500,
        "customerFeePaise": 0,
        "customerFeeBeneficiary": null,
        "discountPaise": 0,
        "discountFundedBy": "NONE",
        "platformFeePaise": 0,
        "gatewayCostPaise": null,
        "providerCostStatus": "UNCONFIGURED",
        "knownProviderCostPaise": null,
        "gatewayCostBearer": "UNCONFIGURED",
        "howdiMarginBeforeTaxPaise": null,
        "customerSubtotalBeforeTaxPaise": 500
      },
      "notes": "Simulation only. The caller must load policies, product prices, party identities, and issued fee obligations from authenticated server sources; this calculator does not prove their authority. No tax, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
    }
  }
]);
