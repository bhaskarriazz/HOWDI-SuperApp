'use strict';

// FIN-CTRL-01 — isolated, non-money simulation engine. No routes, SQL, taxes, charge, or settlement.

// Caller must derive verified business scope, regulatory profile and triggers from trusted server services.

// Never use previews as invoices, price offers, client entitlements or payment authorization.

const DOMAINS = Object.freeze(["RIDE","DELIVERY","WORK","SHOP_VENDOR","ORGANISATION","SCHOOL"]);

class PricingPolicyError extends Error { constructor(code,message){super(message);this.name="PricingPolicyError";this.code=code;} }

function enforce(ok,code,message){if(!ok)throw new PricingPolicyError(code,message);}

function nonnegativeInt(value,label){enforce(Number.isSafeInteger(value)&&value>=0,"INVALID_AMOUNT",`${label} must be a non-negative safe integer in minor currency units`);return value;}

function rateBps(value,label,max=10000){nonnegativeInt(value,label);enforce(value<=max,"INVALID_RATE",`${label} exceeds the configured allowed range`);return value;}

function addSafe(...numbers){const n=numbers.reduce((a,b)=>a+BigInt(b),0n);enforce(n<=BigInt(Number.MAX_SAFE_INTEGER)&&n>=0n,"OVERFLOW","Amount overflow");return Number(n);}

function percentRoundHalfUp(amount,rate){const raw=BigInt(amount)*BigInt(rate);const rounded=(raw+5000n)/10000n;enforce(rounded<=BigInt(Number.MAX_SAFE_INTEGER),"OVERFLOW","Rate overflow");return Number(rounded);}

function calculatePricingPreview(policy,request){
  enforce(policy&&typeof policy==="object"&&request&&typeof request==="object","INVALID_POLICY","Policy and request are required");
  enforce(DOMAINS.includes(policy.domain),"INVALID_DOMAIN","Unsupported domain");
  enforce(["DRAFT","REVIEW_PENDING","APPROVED_PREVIEW"].includes(policy.status),"NOT_SIMULATABLE","Only non-live policy versions can be simulated");
  enforce(/^[A-Za-z0-9._:-]{3,80}$/.test(String(policy.id||""))&&Number.isSafeInteger(policy.version)&&policy.version>0,"INVALID_VERSION","Policy reference and version required");
  enforce(/^[A-Z]{3}$/.test(String(policy.currency||"")),"INVALID_CURRENCY","Currency code required");
  enforce(policy.scope&&/^[A-Z]{2}$/.test(String(policy.scope.countryCode||"")),"INVALID_SCOPE","Country scope required");
  enforce(request.domain===policy.domain&&request.currency===policy.currency,"SCOPE_MISMATCH","Domain/currency must match the selected policy");
  for(const key of ["countryCode","stateCode","cityCode","partnerRef","vehicleClass","serviceClass"]){
    if(policy.scope[key]!=null)enforce(String(request.scope?.[key]||"")===String(policy.scope[key]),"SCOPE_MISMATCH",`${key} does not match selected policy`);
  }
  const now=Date.parse(request.at),from=Date.parse(policy.effectiveFrom),to=policy.effectiveUntil?Date.parse(policy.effectiveUntil):null;
  enforce(Number.isFinite(now)&&Number.isFinite(from)&&(to===null||Number.isFinite(to)&&to>from),"INVALID_DATE","Valid effective/quote timestamps required");
  enforce(now>=from&&(to===null||now<to),"POLICY_NOT_EFFECTIVE","This policy is not effective at the preview time");
  const c=policy.charges||{};
  const base=nonnegativeInt(request.serviceAmountPaise,"serviceAmountPaise");
  const fixed=nonnegativeInt(c.baseFarePaise??0,"baseFarePaise");
  const kmRate=nonnegativeInt(c.perKmPaise??0,"perKmPaise");
  const minuteRate=nonnegativeInt(c.perMinutePaise??0,"perMinutePaise");
  const metres=nonnegativeInt(request.distanceMeters??0,"distanceMeters");
  const minutes=nonnegativeInt(request.durationMinutes??0,"durationMinutes");
  enforce(metres<=1000000&&minutes<=10080,"INPUT_RANGE","Distance or duration beyond safe simulation bounds");
  const distance=Number((BigInt(kmRate)*BigInt(metres)+500n)/1000n);
  const time=addSafe(minuteRate*minutes);
  const serviceSubtotal=addSafe(base,fixed,distance,time);
  const commissionBps=rateBps(c.commissionBps??0,"commissionBps");
  const peakBps=rateBps(c.peakSurchargeBps??0,"peakSurchargeBps",20000);
  const weatherBps=rateBps(c.adverseWeatherSurchargeBps??0,"adverseWeatherSurchargeBps",20000);
  const surgeCapBps=rateBps(c.maxSurchargeBps??0,"maxSurchargeBps",20000);
  enforce(peakBps<=surgeCapBps&&weatherBps<=surgeCapBps,"SURGE_CAP_CONFLICT","Configured surge exceeds its maximum");
  const weather=request.conditions?.weatherSeverity??"SAFE";
  enforce(["SAFE","ADVERSE","UNSAFE"].includes(weather),"INVALID_WEATHER","Unknown weather classification");
  if(weather==="UNSAFE")throw new PricingPolicyError("UNSAFE_SERVICE_SUSPENDED","Unsafe weather or road condition: suspend service, do not surge");
  const peak=request.conditions?.isPeak===true;
  if((peak&&peakBps>0)||(weather==="ADVERSE"&&weatherBps>0))enforce(request.trustedSignals===true,"UNVERIFIED_TRIGGER","Peak/weather adjustments require verified server-side signals");
  const usedSurgeBps=Math.max(peak?peakBps:0,weather==="ADVERSE"?weatherBps:0);
  const surcharge=percentRoundHalfUp(serviceSubtotal,usedSurgeBps);
  const supplierGross=addSafe(serviceSubtotal,surcharge);
  const commission=percentRoundHalfUp(supplierGross,commissionBps);
  const platform=nonnegativeInt(c.platformFeePaise??0,"platformFeePaise");
  const gatewayBps=rateBps(c.gatewayFeeBps??0,"gatewayFeeBps");
  const gatewayFixed=nonnegativeInt(c.gatewayFixedPaise??0,"gatewayFixedPaise");
  const gateway=addSafe(percentRoundHalfUp(supplierGross,gatewayBps),gatewayFixed);
  const bearer=c.gatewayCostBearer??"PLATFORM";
  enforce(["PLATFORM","PARTNER","CUSTOMER"].includes(bearer),"INVALID_GATEWAY_BEARER","Unsupported fee bearer");
  enforce(bearer!=="CUSTOMER"||policy.legalCustomerPassThroughApproved===true,"PASS_THROUGH_NOT_APPROVED","Gateway fees cannot be passed to customers without legal/contract authorization");
  const gatewayOnCustomer=bearer==="CUSTOMER"?gateway:0, gatewayOnPartner=bearer==="PARTNER"?gateway:0, gatewayOnPlatform=bearer==="PLATFORM"?gateway:0;
  const partnerNet=supplierGross-commission-gatewayOnPartner;
  enforce(partnerNet>=0&&partnerNet>=nonnegativeInt(c.minPartnerNetPaise??0,"minPartnerNetPaise"),"PARTNER_FLOOR","Partner net would violate the approved floor");
  const customerBeforeTax=addSafe(supplierGross,platform,gatewayOnCustomer);
  const howdiBeforeTax=commission+platform-gatewayOnPlatform;
  if(policy.domain==="RIDE"){
    const legal=request.regulatory;
    enforce(legal?.fromApprovedCatalog===true,"LEGAL_PROFILE_REQUIRED","Passenger ride preview requires a separately approved jurisdictional fare rule");
    const cap=nonnegativeInt(legal.maxPreTaxFarePaise,"maxPreTaxFarePaise");
    const minimumShare=rateBps(legal.minPartnerShareBps??0,"minPartnerShareBps");
    enforce(customerBeforeTax<=cap,"REGULATED_FARE_CAP","Pre-tax quote exceeds configured jurisdictional preview cap");
    enforce(partnerNet>=percentRoundHalfUp(supplierGross,minimumShare),"REGULATED_PARTNER_SHARE","Driver share below configured minimum");
  }
  return Object.freeze({
    state:"PREVIEW_ONLY",payable:false,finalTotalPaise:null,taxStatus:"LEGAL_TAX_PROFILE_REQUIRED",
    policyId:policy.id,policyVersion:policy.version,domain:policy.domain,currency:policy.currency,
    breakdown:Object.freeze({serviceBasePaise:base,fixedPaise:fixed,distancePaise:distance,timePaise:time,serviceSubtotalPaise:serviceSubtotal,surchargePaise:surcharge,surgeBps:usedSurgeBps,supplierGrossPaise:supplierGross,commissionPaise:commission,platformFeePaise:platform,gatewayCostPaise:gateway,gatewayCostBearer:bearer,partnerNetBeforeTaxPaise:partnerNet,howdiMarginBeforeTaxPaise:howdiBeforeTax,customerSubtotalBeforeTaxPaise:customerBeforeTax}),
    notes:"Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed."
  });
}

module.exports = { calculatePricingPreview, PricingPolicyError, DOMAINS };

