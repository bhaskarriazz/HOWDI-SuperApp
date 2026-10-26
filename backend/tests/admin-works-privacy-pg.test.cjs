"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { legacyBookingListSql, legacyJourneySql, legacyLifecycleSql, legacyWorksBooking, legacyWorksJourney, legacyWorksLifecycle } = require('../admin-works-privacy.cjs');

const baseUrl = process.env.WORKS_PG_URL;

test('legacy Works Admin list and detail SQL run on isolated PostgreSQL and return a privacy-limited contract', { skip: !baseUrl }, async () => {
  const db = `howdi_works_privacy_preview_${process.pid}_${Math.floor(Math.random() * 1e6)}`;
  const adminUrl = new URL(baseUrl);
  const root = new Client({ connectionString: adminUrl.toString() });
  let app;
  await root.connect();
  try {
    await root.query(`CREATE DATABASE ${db}`);
    const appUrl = new URL(adminUrl); appUrl.pathname = `/${db}`;
    app = new Client({ connectionString: appUrl.toString() }); await app.connect();
    await app.query(`
      CREATE TABLE works_work_orders(id bigint,work_code text,title text,service_name text,city text,pincode text,budget numeric,schedule_date date,schedule_time time,status text,customer_user_id bigint,customer_name text,customer_phone text,created_at timestamptz,updated_at timestamptz);
      CREATE TABLE works_job_journeys(id bigint,work_order_id bigint,worker_id bigint,stage text,pin_verified boolean,accepted_at timestamptz,journey_started_at timestamptz,arrived_at timestamptz,work_started_at timestamptz,completed_at timestamptz,customer_confirmed_at timestamptz,checked_out_at timestamptz,closed_at timestamptz,eta_minutes int,last_latitude numeric,last_longitude numeric,updated_at timestamptz);
      CREATE TABLE works_completion_confirmations(work_order_id bigint,status text,note text);
      CREATE TABLE works_cases(work_order_id bigint,status text,customer_phone text);
      CREATE TABLE works_payments(work_order_id bigint,amount numeric);
      CREATE TABLE works_reviews(work_order_id bigint,body text);
      INSERT INTO works_work_orders VALUES(1,'HOWDI-WORK-1','Tap fix','Plumbing','Pune','411001',5000,'2026-10-27','12:00','accepted',101,'Customer Secret','9876543210',NOW(),NOW());
      INSERT INTO works_job_journeys(work_order_id,worker_id,stage,pin_verified,eta_minutes,last_latitude,last_longitude) VALUES(1,202,'arrived',false,8,18.5,73.8);
      INSERT INTO works_completion_confirmations VALUES(1,'pending','private note');
      INSERT INTO works_cases VALUES(1,'open','9876543210'); INSERT INTO works_payments VALUES(1,5000); INSERT INTO works_reviews VALUES(1,'private review');
    `);
    const rows = await app.query(legacyBookingListSql('WHERE LOWER(COALESCE(j.stage,wo.status))=$1'), ['arrived']);
    const life = await app.query(legacyLifecycleSql, [1]);
    const journey = await app.query(legacyJourneySql, [1]);
    const payload = { booking: legacyWorksBooking(rows.rows[0]), journey: legacyWorksJourney(journey.rows[0]), lifecycle: legacyWorksLifecycle(life.rows[0]) };
    assert.equal(rows.rowCount, 1); assert.equal(payload.booking.workCode, 'HOWDI-WORK-1');
    assert.deepEqual(payload.lifecycle, { paymentEventCount: 1, hasReview: true, hasCompletion: true, caseCount: 1 });
    assert.doesNotMatch(JSON.stringify(payload), /Customer Secret|9876543210|411001|5000|18\.5|73\.8|private note|private review|customer_user_id|worker_id|"id"|"payment"|"review"/i);
    assert.deepEqual(rows.fields.map((f) => f.name).sort(), ['accepted_at','arrived_at','city','completed_at','completion_status','created_at','customer_confirmed_at','journey_started_at','journey_stage','open_case_count','pin_verified','schedule_date','schedule_time','service_name','title','updated_at','work_started_at','work_code','work_status'].sort());
  } finally {
    if (app) await app.end();
    await root.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
    await root.end();
  }
});
