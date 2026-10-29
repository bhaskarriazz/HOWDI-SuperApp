#!/usr/bin/env node
// SHOP-SEC-02-R3 — unit cases for the pure HOWDI delivery transition planner, plus the transition matrix generator.
//   node backend/tests/howdi-delivery-transitions.test.cjs            → asserts
//   node backend/tests/howdi-delivery-transitions.test.cjs --matrix   → prints the markdown transition matrix
const H=require('../howdi-delivery-transitions.cjs');
const CURRENT=["PENDING_ACCEPTANCE","AWAITING_HOWDI_WAREHOUSE","READY_TO_PACK","READY_TO_SHIP","SHIPROCKET_CREATED","AWB_ASSIGNED","PICKUP_SCHEDULED","ACCEPTED","PACKED","SHIPPED","OUT_FOR_DELIVERY","DELIVERED","CANCELLED","RETURNED","WEIRD_STATE"];
const TARGETS=["ACCEPTED","PACKED","SHIPPED","OUT_FOR_DELIVERY","DELIVERED","CANCELLED","RETURNED"];
let pass=0,fail=0;const t=(n,c,x)=>{if(c)pass++;else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x));}};
const cell=(c,g)=>{const p=H.planTransition(c,g);return p.action==='noop'?'NOOP':p.action==='apply'?('APPLY'+(p.intermediates.length?'['+p.intermediates.join('>')+']':'')):`REJECT:${p.code}`;};

// Explicit order → delivery mapping
t('CONFIRMED maps to ACCEPTED',H.ORDER_TO_DELIVERY.CONFIRMED==='ACCEPTED');
t('PACKED maps to PACKED (not unmapped)',H.ORDER_TO_DELIVERY.PACKED==='PACKED');
t('PLACED / PROCESSING have no HOWDI equivalent',!Object.prototype.hasOwnProperty.call(H.ORDER_TO_DELIVERY,'PLACED')&&!Object.prototype.hasOwnProperty.call(H.ORDER_TO_DELIVERY,'PROCESSING'));
t('every mapped target is a known delivery target',Object.values(H.ORDER_TO_DELIVERY).every((x)=>H.DELIVERY_TARGETS.has(x)));

// Forward chain, branch and identity
t('ACCEPTED → PACKED applies with no intermediates',cell('ACCEPTED','PACKED')==='APPLY');
t('ACCEPTED → DELIVERED records PACKED, SHIPPED, OUT_FOR_DELIVERY',cell('ACCEPTED','DELIVERED')==='APPLY[PACKED>SHIPPED>OUT_FOR_DELIVERY]');
t('PENDING_ACCEPTANCE → PACKED records ACCEPTED',cell('PENDING_ACCEPTANCE','PACKED')==='APPLY[ACCEPTED]');
t('identical state is NOOP',cell('PACKED','PACKED')==='NOOP');
t('OUT_FOR_DELIVERY → SHIPPED rejected as backward',cell('OUT_FOR_DELIVERY','SHIPPED')==='REJECT:INVALID_STATUS_TRANSITION');
t('SHIPPED → PACKED rejected as backward',cell('SHIPPED','PACKED')==='REJECT:INVALID_STATUS_TRANSITION');
t('READY_TO_PACK → ACCEPTED rejected as lateral',cell('READY_TO_PACK','ACCEPTED')==='REJECT:INVALID_STATUS_TRANSITION');
t('PICKUP_SCHEDULED → PACKED rejected as lateral',cell('PICKUP_SCHEDULED','PACKED')==='REJECT:INVALID_STATUS_TRANSITION');
t('PICKUP_SCHEDULED → SHIPPED applies',cell('PICKUP_SCHEDULED','SHIPPED')==='APPLY');
t('DELIVERED → SHIPPED rejected (backward from terminal)',cell('DELIVERED','SHIPPED')==='REJECT:INVALID_STATUS_TRANSITION');
t('DELIVERED → CANCELLED rejected (terminal conflict)',cell('DELIVERED','CANCELLED')==='REJECT:SHIPMENT_STATE_CONFLICT');
t('ACCEPTED → CANCELLED branch applies with no intermediates',cell('ACCEPTED','CANCELLED')==='APPLY');
t('CANCELLED → PACKED rejected (terminal conflict)',cell('CANCELLED','PACKED')==='REJECT:SHIPMENT_STATE_CONFLICT');
t('RETURNED → DELIVERED rejected (terminal conflict)',cell('RETURNED','DELIVERED')==='REJECT:SHIPMENT_STATE_CONFLICT');

// Unmapped / unknown states fail closed, never success
t('unknown current state rejected UNMAPPED_SHIPMENT_STATE',cell('WEIRD_STATE','PACKED')==='REJECT:UNMAPPED_SHIPMENT_STATE');
t('empty current state rejected',cell('','PACKED')==='REJECT:UNMAPPED_SHIPMENT_STATE');
t('unknown target rejected UNMAPPED_DELIVERY_TARGET',H.planTransition('ACCEPTED','PLACED').code==='UNMAPPED_DELIVERY_TARGET');
t('PROCESSING target rejected UNMAPPED_DELIVERY_TARGET',H.planTransition('ACCEPTED','PROCESSING').code==='UNMAPPED_DELIVERY_TARGET');

// Order status derivation (same rule the helper and verification use)
t('all ACCEPTED items → CONFIRMED',H.orderStatusFromItemStates(['ACCEPTED','ACCEPTED'])==='CONFIRMED');
t('all PACKED → PACKED',H.orderStatusFromItemStates(['PACKED','PACKED'])==='PACKED');
t('mixed PACKED/ACCEPTED → PACKED (PACKED checked before ACCEPTED, as in the original helper)',H.orderStatusFromItemStates(['PACKED','ACCEPTED'])==='PACKED');
t('any OUT_FOR_DELIVERY → OUT_FOR_DELIVERY',H.orderStatusFromItemStates(['SHIPPED','OUT_FOR_DELIVERY'])==='OUT_FOR_DELIVERY');
t('all DELIVERED → DELIVERED',H.orderStatusFromItemStates(['DELIVERED','DELIVERED'])==='DELIVERED');
t('all CANCELLED → CANCELLED',H.orderStatusFromItemStates(['CANCELLED'])==='CANCELLED');
t('empty → PROCESSING',H.orderStatusFromItemStates([])==='PROCESSING');

if(process.argv.includes('--matrix')){
  const lines=['| Current \\ Target | '+TARGETS.join(' | ')+' |','|---|'+TARGETS.map(()=>'---').join('|')+'|'];
  for(const c of CURRENT)lines.push(`| ${c} | `+TARGETS.map((g)=>cell(c,g)).join(' | ')+' |');
  console.log(lines.join('\n'));
  console.log('\nOrder label → delivery target: '+Object.entries(H.ORDER_TO_DELIVERY).map(([k,v])=>`${k}→${v}`).join(', ')+'. PLACED and PROCESSING are refused on orders with HOWDI shipments.');
}
console.log(`howdi-delivery-transitions: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
