-- Bounded Global Documents Customer acceptance schema.
-- DDL was selectively extracted offline from a schema-only snapshot at the
-- listed allowlist. No data, historic owners/grants, unrelated tables or
-- migration 0036 are included. Current source compatibility columns follow.
\set ON_ERROR_STOP on
\ir guard-customer.psql
SET ROLE howdi_doc_accept_owner;
DO $$ BEGIN
  IF current_database() <> 'howdi_documents_disposable_preview'
     OR current_user <> 'howdi_doc_accept_owner' THEN
    RAISE EXCEPTION 'Customer schema target/role guard failed';
  END IF;
END $$;
-- Name: account_types; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.account_types (
    id bigint NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: account_types_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.account_types_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: account_types_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.account_types_id_seq OWNED BY public.account_types.id;


--

-- Name: commerce_delivery_resolution_cases; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_delivery_resolution_cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_exception_id bigint NOT NULL,
    shipment_id uuid NOT NULL,
    order_id uuid NOT NULL,
    resolution_type character varying(40) NOT NULL,
    status character varying(30) DEFAULT 'OPEN'::character varying NOT NULL,
    refund_amount numeric(12,2),
    replacement_order_id uuid,
    finance_review_required boolean DEFAULT false NOT NULL,
    operations_review_required boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    approved_by character varying(160),
    replacement_created_at timestamp with time zone,
    replacement_failure_reason text,
    decision_state character varying(40),
    decision_reason text,
    decision_at timestamp with time zone,
    final_resolution character varying(40),
    payment_refund_id bigint,
    refund_approved_amount numeric(12,2),
    finance_approved_at timestamp with time zone,
    finance_approved_by character varying(160),
    reopened_at timestamp with time zone,
    reopen_reason text
);


--

-- Name: commerce_delivery_resolution_events; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_delivery_resolution_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_exception_id bigint NOT NULL,
    shipment_id uuid NOT NULL,
    order_id uuid NOT NULL,
    event_type character varying(60) NOT NULL,
    actor_type character varying(30) NOT NULL,
    actor_reference character varying(160),
    customer_visible boolean DEFAULT true NOT NULL,
    note text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_document_sequences; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_document_sequences (
    document_type character varying(30) NOT NULL,
    seller_key character varying(120) NOT NULL,
    financial_year character varying(12) NOT NULL,
    next_number bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_fulfillment_events; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_fulfillment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    order_id uuid NOT NULL,
    event_type character varying(60) NOT NULL,
    from_status character varying(40),
    to_status character varying(40),
    actor_type character varying(30) NOT NULL,
    actor_reference character varying(160),
    customer_visible boolean DEFAULT true NOT NULL,
    note text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_order_resolution_limits; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_order_resolution_limits (
    root_order_id uuid NOT NULL,
    max_replacements integer DEFAULT 1 NOT NULL,
    replacements_created integer DEFAULT 0 NOT NULL,
    refund_review_opened boolean DEFAULT false NOT NULL,
    manual_review_required boolean DEFAULT false NOT NULL,
    locked_at timestamp with time zone,
    lock_reason text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_order_tax_lines; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_order_tax_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    order_item_id uuid,
    product_id character varying(120),
    vendor_profile_id bigint,
    hsn_sac_code character varying(20),
    supply_type character varying(20) DEFAULT 'GOODS'::character varying NOT NULL,
    tax_mode character varying(20) DEFAULT 'EXCLUSIVE'::character varying NOT NULL,
    jurisdiction character varying(20) NOT NULL,
    seller_state character varying(120),
    buyer_state character varying(120),
    taxable_value numeric(14,2) NOT NULL,
    cgst_rate numeric(7,4) DEFAULT 0 NOT NULL,
    sgst_rate numeric(7,4) DEFAULT 0 NOT NULL,
    igst_rate numeric(7,4) DEFAULT 0 NOT NULL,
    cess_rate numeric(7,4) DEFAULT 0 NOT NULL,
    cgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    igst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    cess_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total_tax numeric(14,2) DEFAULT 0 NOT NULL,
    rule_id bigint,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_payment_attempts; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_payment_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    attempt_code character varying(120) NOT NULL,
    order_id uuid NOT NULL,
    transaction_id bigint NOT NULL,
    customer_user_id bigint NOT NULL,
    payment_kind character varying(20) NOT NULL,
    method character varying(60),
    status character varying(30) NOT NULL,
    expected_amount numeric(14,2) NOT NULL,
    expected_currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    provider character varying(80),
    provider_payment_id character varying(180),
    provider_event_id character varying(180),
    failure_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    attempt_no integer DEFAULT 1 NOT NULL,
    expires_at timestamp with time zone,
    expired_at timestamp with time zone,
    superseded_at timestamp with time zone,
    retry_of_attempt_id uuid,
    inventory_released_at timestamp with time zone,
    campaign_released_at timestamp with time zone,
    CONSTRAINT commerce_payment_attempts_payment_kind_check CHECK (((payment_kind)::text = ANY (ARRAY[('COD'::character varying)::text, ('ONLINE'::character varying)::text])))
);


--

-- Name: commerce_replacement_events; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_replacement_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    resolution_case_id uuid NOT NULL,
    original_order_id uuid NOT NULL,
    replacement_order_id uuid,
    event_type character varying(60) NOT NULL,
    actor_type character varying(30) NOT NULL,
    actor_reference character varying(160),
    note text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_resolution_decisions; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_resolution_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    root_order_id uuid NOT NULL,
    affected_order_id uuid NOT NULL,
    shipment_exception_id bigint,
    decision character varying(40) NOT NULL,
    reason text NOT NULL,
    risk_flags jsonb DEFAULT '[]'::jsonb NOT NULL,
    actor_type character varying(30) DEFAULT 'SYSTEM'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_resolution_finance_events; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_resolution_finance_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    resolution_case_id uuid NOT NULL,
    root_order_id uuid NOT NULL,
    payment_refund_id bigint,
    event_type character varying(60) NOT NULL,
    actor_reference character varying(160),
    amount numeric(12,2),
    note text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_tax_document_lines; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_tax_document_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    order_item_id uuid,
    product_id character varying(120),
    description character varying(255),
    sku character varying(120),
    hsn_sac_code character varying(20),
    quantity integer NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    taxable_value numeric(14,2) DEFAULT 0 NOT NULL,
    cgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    igst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    cess_amount numeric(14,2) DEFAULT 0 NOT NULL,
    line_total numeric(14,2) DEFAULT 0 NOT NULL,
    tax_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

-- Name: commerce_tax_documents; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.commerce_tax_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_number character varying(100) NOT NULL,
    document_type character varying(30) NOT NULL,
    order_id uuid NOT NULL,
    vendor_profile_id bigint,
    seller_key character varying(120) NOT NULL,
    status character varying(30) DEFAULT 'ISSUED'::character varying NOT NULL,
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    subtotal numeric(14,2) DEFAULT 0 NOT NULL,
    discount_total numeric(14,2) DEFAULT 0 NOT NULL,
    taxable_total numeric(14,2) DEFAULT 0 NOT NULL,
    cgst_total numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_total numeric(14,2) DEFAULT 0 NOT NULL,
    igst_total numeric(14,2) DEFAULT 0 NOT NULL,
    cess_total numeric(14,2) DEFAULT 0 NOT NULL,
    tax_total numeric(14,2) DEFAULT 0 NOT NULL,
    shipping_total numeric(14,2) DEFAULT 0 NOT NULL,
    grand_total numeric(14,2) DEFAULT 0 NOT NULL,
    seller_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    buyer_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    tax_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    source_document_id uuid,
    reason text,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    document_hash character varying(64),
    refund_id bigint,
    integrity_status character varying(30) DEFAULT 'UNVERIFIED'::character varying NOT NULL,
    document_version integer DEFAULT 1 NOT NULL,
    supersedes_document_id uuid,
    superseded_at timestamp with time zone,
    voided_at timestamp with time zone,
    void_reason text
);


--

-- Name: howdi_auth_throttle; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.howdi_auth_throttle (
    scope character varying(20) NOT NULL,
    key_hash character(64) NOT NULL,
    attempts integer NOT NULL,
    window_start timestamp with time zone NOT NULL,
    locked_until timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


--

-- Name: howdi_connect_profiles; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.howdi_connect_profiles (
    user_id bigint NOT NULL,
    headline character varying(240) DEFAULT ''::character varying NOT NULL,
    about text DEFAULT ''::text NOT NULL,
    private_profile boolean DEFAULT false NOT NULL,
    activity_visible boolean DEFAULT true NOT NULL,
    story_audience character varying(30) DEFAULT 'Everyone'::character varying NOT NULL,
    message_mode character varying(30) DEFAULT 'Keep'::character varying NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    profile_type character varying(30) DEFAULT 'PERSONAL'::character varying NOT NULL,
    professional_category character varying(60) DEFAULT 'GENERAL'::character varying NOT NULL,
    profession_title character varying(160) DEFAULT ''::character varying NOT NULL,
    organization_name character varying(200) DEFAULT ''::character varying NOT NULL,
    education_focus character varying(200) DEFAULT ''::character varying NOT NULL,
    expertise text DEFAULT ''::text NOT NULL,
    interests text DEFAULT ''::text NOT NULL,
    status_message character varying(160) DEFAULT ''::character varying NOT NULL,
    availability_status character varying(30) DEFAULT 'AVAILABLE'::character varying NOT NULL,
    discoverable boolean DEFAULT true NOT NULL,
    contact_permission character varying(30) DEFAULT 'EVERYONE'::character varying NOT NULL,
    creator_mode boolean DEFAULT false NOT NULL,
    professional_mode boolean DEFAULT false NOT NULL,
    portfolio_url text DEFAULT ''::text NOT NULL,
    social_links jsonb DEFAULT '{}'::jsonb NOT NULL,
    avatar_data text,
    cover_data text,
    profile_image text DEFAULT ''::text NOT NULL,
    student_level character varying(120) DEFAULT ''::character varying NOT NULL,
    institution_type character varying(120) DEFAULT ''::character varying NOT NULL,
    service_area character varying(240) DEFAULT ''::character varying NOT NULL,
    service_rate_text character varying(120) DEFAULT ''::character varying NOT NULL,
    public_username character varying(30),
    visitor_visibility character varying(20) DEFAULT 'EVERYONE'::character varying NOT NULL,
    follower_list_visibility character varying(20) DEFAULT 'EVERYONE'::character varying NOT NULL,
    mention_permission character varying(20) DEFAULT 'EVERYONE'::character varying NOT NULL,
    tag_permission character varying(20) DEFAULT 'FOLLOWERS'::character varying NOT NULL,
    identity_verified boolean DEFAULT false NOT NULL,
    verified_at timestamp with time zone
);


--

-- Name: learning_course_entitlements; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.learning_course_entitlements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    course_id uuid NOT NULL,
    purchase_id uuid,
    entitlement_status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    source character varying(40) DEFAULT 'PURCHASE'::character varying NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    learning_subscription_id uuid
);


--

-- Name: learning_courses; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.learning_courses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title character varying(255) NOT NULL,
    description text,
    category character varying(120),
    level character varying(50),
    duration_minutes integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    tagline character varying(255),
    language character varying(60) DEFAULT 'English'::character varying NOT NULL,
    teaching_style character varying(80) DEFAULT 'GRANDMA_GUIDED'::character varying NOT NULL,
    publish_status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    thumbnail_url text,
    outcomes jsonb DEFAULT '[]'::jsonb NOT NULL,
    materials jsonb DEFAULT '[]'::jsonb NOT NULL,
    project_required boolean DEFAULT true NOT NULL,
    certificate_enabled boolean DEFAULT true NOT NULL,
    price numeric(12,2) DEFAULT 0 NOT NULL,
    sale_price numeric(12,2),
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    purchase_mode character varying(30) DEFAULT 'FREE'::character varying NOT NULL,
    access_days integer,
    refund_policy_text text,
    live_class_included boolean DEFAULT false NOT NULL,
    purchase_terms jsonb DEFAULT '{}'::jsonb NOT NULL,
    v8_teacher_user_id bigint
);


--

-- Name: learning_skill_passport_evidence; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.learning_skill_passport_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    course_id uuid NOT NULL,
    evidence_type character varying(30) NOT NULL,
    evidence_ref uuid NOT NULL,
    title character varying(255) NOT NULL,
    skill_label character varying(255),
    score integer,
    verification_status character varying(30) DEFAULT 'VERIFIED'::character varying NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone DEFAULT now() NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    skill_level character varying(30),
    CONSTRAINT learning_skill_passport_evidence_evidence_type_check CHECK (((evidence_type)::text = ANY (ARRAY[('PRACTICE'::character varying)::text, ('PROJECT'::character varying)::text]))),
    CONSTRAINT learning_skill_passport_evidence_score_check CHECK (((score IS NULL) OR ((score >= 0) AND (score <= 100)))),
    CONSTRAINT learning_skill_passport_evidence_verification_status_check CHECK (((verification_status)::text = ANY (ARRAY[('VERIFIED'::character varying)::text, ('REVOKED'::character varying)::text])))
);


--

-- Name: order_items; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    product_id character varying(120),
    product_name character varying(255) NOT NULL,
    sku character varying(120),
    image_url text,
    variant_name character varying(255),
    quantity integer NOT NULL,
    unit_price numeric(12,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    line_total numeric(12,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    commercial_agreement_id bigint,
    commercial_version integer,
    commercial_basis_amount numeric(14,2) DEFAULT 0 NOT NULL,
    commercial_commission_amount numeric(14,2) DEFAULT 0 NOT NULL,
    commercial_commission_type character varying(30),
    commercial_commission_value numeric(12,4),
    free_commission_applied boolean DEFAULT false NOT NULL,
    vendor_discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    howdi_discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    unallocated_discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    commercial_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    vendor_profile_id bigint,
    variant_id bigint,
    selected_colour character varying(120),
    selected_size character varying(120),
    fulfillment_status character varying(30) DEFAULT 'NEW'::character varying NOT NULL,
    reserved_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now(),
    accepted_at timestamp with time zone,
    packed_at timestamp with time zone,
    shipped_at timestamp with time zone,
    delivered_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    fulfillment_mode character varying(30) DEFAULT 'vendor_dispatch'::character varying NOT NULL,
    commercial_owner character varying(20) DEFAULT 'vendor'::character varying NOT NULL,
    inventory_restored_at timestamp with time zone,
    hsn_sac_code character varying(20),
    taxable_value numeric(14,2) DEFAULT 0 NOT NULL,
    cgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    igst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    cess_amount numeric(14,2) DEFAULT 0 NOT NULL,
    original_order_item_id uuid,
    CONSTRAINT order_items_quantity_check CHECK ((quantity > 0))
);


--

-- Name: order_shipment_items; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.order_shipment_items (
    shipment_id uuid NOT NULL,
    order_item_id uuid NOT NULL
);


--

-- Name: order_shipments; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.order_shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    dispatch_owner_type character varying(20) NOT NULL,
    vendor_profile_id bigint,
    warehouse_id bigint,
    provider character varying(30) DEFAULT 'shiprocket'::character varying NOT NULL,
    status character varying(40) DEFAULT 'PENDING_ACCEPTANCE'::character varying NOT NULL,
    pickup_code character varying(150),
    shiprocket_order_id character varying(120),
    shiprocket_shipment_id character varying(120),
    awb_code character varying(160),
    courier_name character varying(160),
    tracking_url text,
    pickup_scheduled_at timestamp with time zone,
    shipped_at timestamp with time zone,
    delivered_at timestamp with time zone,
    weight_kg numeric(10,3),
    length_cm numeric(10,2),
    width_cm numeric(10,2),
    height_cm numeric(10,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_reference character varying(180),
    provider_status character varying(180),
    provider_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    logistics_zone_id bigint,
    logistics_hub_id bigint,
    assigned_rider_id bigint,
    provider_selected_at timestamp with time zone,
    provider_selection_reason text,
    own_courier_name character varying(160),
    own_tracking_number character varying(180),
    own_tracking_url text,
    accepted_at timestamp with time zone,
    packed_at timestamp with time zone,
    courier_company_id character varying(80),
    pickup_token_number character varying(180),
    tracking_status character varying(180),
    tracking_payload jsonb,
    last_tracked_at timestamp with time zone,
    logistics_error text,
    logistics_error_at timestamp with time zone,
    admin_note text,
    last_admin_action_at timestamp with time zone,
    delivery_method character varying(30),
    delivery_charge numeric(12,2) DEFAULT 0 NOT NULL,
    delivery_charge_payer character varying(20) DEFAULT 'customer'::character varying NOT NULL,
    selection_deadline_at timestamp with time zone,
    quoted_shipping_charge numeric(14,2) DEFAULT 0 NOT NULL,
    promised_delivery_from date,
    promised_delivery_to date,
    shipping_rule_id bigint,
    shipping_quote_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    acceptance_due_at timestamp with time zone,
    packing_due_at timestamp with time zone,
    handover_due_at timestamp with time zone,
    rejected_at timestamp with time zone,
    rejection_reason text,
    handover_at timestamp with time zone,
    fulfillment_version integer DEFAULT 1 NOT NULL,
    sla_state character varying(40) DEFAULT 'ON_TRACK'::character varying NOT NULL
);


--

-- Name: orders; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number character varying(80) NOT NULL,
    user_id bigint NOT NULL,
    address_id uuid,
    status character varying(40) DEFAULT 'PLACED'::character varying NOT NULL,
    payment_status character varying(40) DEFAULT 'PENDING'::character varying NOT NULL,
    payment_method character varying(60),
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    discount_total numeric(12,2) DEFAULT 0 NOT NULL,
    shipping_total numeric(12,2) DEFAULT 0 NOT NULL,
    tax_total numeric(12,2) DEFAULT 0 NOT NULL,
    grand_total numeric(12,2) DEFAULT 0 NOT NULL,
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    delivery_name character varying(150),
    delivery_phone character varying(30),
    delivery_address_line1 text,
    delivery_address_line2 text,
    delivery_landmark text,
    delivery_city character varying(100),
    delivery_state character varying(100),
    delivery_pincode character varying(20),
    delivery_country character varying(100),
    cancel_reason text,
    cancelled_at timestamp with time zone,
    delivered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    cancellation_refund_id bigint,
    cancellation_requested_at timestamp with time zone,
    cancellation_finalized_at timestamp with time zone,
    cancellation_previous_status character varying(60),
    cancellation_state character varying(40),
    pricing_integrity jsonb DEFAULT '{}'::jsonb NOT NULL,
    coupon_code character varying(50),
    coupon_discount_total numeric(14,2) DEFAULT 0 NOT NULL,
    confirmation_state character varying(40) DEFAULT 'AWAITING_PAYMENT'::character varying NOT NULL,
    confirmed_at timestamp with time zone,
    tax_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    order_kind character varying(30) DEFAULT 'SALE'::character varying NOT NULL,
    original_order_id uuid,
    replacement_case_id uuid,
    replacement_sequence integer,
    replacement_state character varying(40),
    replacement_inventory_restored_at timestamp with time zone,
    replacement_completed_at timestamp with time zone,
    resolution_root_order_id uuid,
    resolution_generation integer DEFAULT 0 NOT NULL
);


--

-- Name: payment_refunds; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.payment_refunds (
    id bigint NOT NULL,
    refund_code character varying(120) NOT NULL,
    transaction_id bigint NOT NULL,
    order_id uuid,
    amount numeric(14,2) NOT NULL,
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    reason text NOT NULL,
    status character varying(40) DEFAULT 'REQUESTED'::character varying NOT NULL,
    requested_by character varying(180),
    approved_by character varying(180),
    rejected_by character varying(180),
    processed_by character varying(180),
    failed_by character varying(180),
    external_refund_reference character varying(220),
    gateway_status character varying(80),
    admin_note text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    rejected_at timestamp with time zone,
    processed_at timestamp with time zone,
    failed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_refunds_amount_check CHECK ((amount > (0)::numeric))
);


--

-- Name: payment_refunds_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.payment_refunds_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: payment_refunds_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.payment_refunds_id_seq OWNED BY public.payment_refunds.id;


--

-- Name: payment_transactions; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.payment_transactions (
    id bigint NOT NULL,
    transaction_code character varying(120) NOT NULL,
    order_id uuid,
    customer_user_id bigint,
    provider character varying(80) DEFAULT 'HOWDI'::character varying NOT NULL,
    provider_payment_id character varying(180),
    provider_event_id character varying(180),
    method character varying(80),
    amount numeric(14,2) DEFAULT 0 NOT NULL,
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    status character varying(40) DEFAULT 'PENDING'::character varying NOT NULL,
    source character varying(60) DEFAULT 'ORDER_BACKFILL'::character varying NOT NULL,
    reference character varying(220),
    provider_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    paid_at timestamp with time zone,
    failed_at timestamp with time zone,
    refunded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    checkout_quote_token character varying(96),
    checkout_idempotency_key character varying(120)
);


--

-- Name: payment_transactions_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.payment_transactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: payment_transactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.payment_transactions_id_seq OWNED BY public.payment_transactions.id;


--

-- Name: shipment_exceptions; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.shipment_exceptions (
    id bigint NOT NULL,
    shipment_id uuid NOT NULL,
    order_id character varying(180),
    exception_type character varying(80) NOT NULL,
    raw_status character varying(180),
    severity character varying(30) DEFAULT 'medium'::character varying NOT NULL,
    status character varying(40) DEFAULT 'OPEN'::character varying NOT NULL,
    source character varying(60) DEFAULT 'shiprocket'::character varying NOT NULL,
    title character varying(220),
    details text,
    resolution_note text,
    assigned_to character varying(180),
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    acknowledged_at timestamp with time zone,
    resolved_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    resolution_action character varying(80),
    customer_contacted_at timestamp with time zone,
    vendor_contacted_at timestamp with time zone,
    courier_escalated_at timestamp with time zone,
    reattempt_requested_at timestamp with time zone,
    rto_recommended_at timestamp with time zone,
    customer_action character varying(40),
    customer_note text,
    customer_action_at timestamp with time zone,
    reattempt_count integer DEFAULT 0 NOT NULL,
    max_reattempts integer DEFAULT 2 NOT NULL,
    next_attempt_at timestamp with time zone,
    resolution_type character varying(40),
    refund_required boolean DEFAULT false NOT NULL,
    replacement_required boolean DEFAULT false NOT NULL,
    provider_action_required boolean DEFAULT false NOT NULL
);


--

-- Name: shipment_exceptions_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.shipment_exceptions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: shipment_exceptions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.shipment_exceptions_id_seq OWNED BY public.shipment_exceptions.id;


--

-- Name: user_course_enrollments; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.user_course_enrollments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    course_id uuid NOT NULL,
    progress integer DEFAULT 0 NOT NULL,
    status character varying(30) DEFAULT 'ENROLLED'::character varying NOT NULL,
    started_at timestamp with time zone DEFAULT now(),
    completed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT user_course_enrollments_progress_check CHECK (((progress >= 0) AND (progress <= 100))),
    CONSTRAINT user_course_enrollments_status_check CHECK (((status)::text = ANY (ARRAY[('ENROLLED'::character varying)::text, ('IN_PROGRESS'::character varying)::text, ('COMPLETED'::character varying)::text])))
);


--

-- Name: user_learning_certificates; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.user_learning_certificates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    course_id uuid NOT NULL,
    certificate_code character varying(80) NOT NULL,
    issued_at timestamp with time zone DEFAULT now(),
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    assessment_attempt_id uuid,
    revoked_at timestamp with time zone,
    revoked_reason text,
    issued_by character varying(180) DEFAULT 'HOWDI'::character varying NOT NULL,
    CONSTRAINT user_learning_certificates_status_check CHECK (((status)::text = ANY (ARRAY[('ACTIVE'::character varying)::text, ('REVOKED'::character varying)::text])))
);


--

-- Name: user_security_events; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.user_security_events (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    event_type character varying(80) NOT NULL,
    event_message text,
    device_name character varying(255),
    browser_name character varying(255),
    ip_address character varying(100),
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--

-- Name: user_security_events_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.user_security_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: user_security_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.user_security_events_id_seq OWNED BY public.user_security_events.id;


--

-- Name: user_sessions; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.user_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    session_token text,
    device_name character varying(255),
    browser_name character varying(255),
    ip_address character varying(100),
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    last_seen_at timestamp with time zone DEFAULT now(),
    expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    revoked_at timestamp with time zone,
    revoked_reason character varying(255),
    session_token_hash character(64),
    CONSTRAINT user_sessions_no_plaintext_chk CHECK ((session_token IS NULL))
);


--

-- Name: users; Type: TABLE; Schema: public; Owner set by this disposable run
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    full_name character varying(150) NOT NULL,
    email character varying(255),
    phone character varying(20),
    password_hash text,
    role character varying(50) DEFAULT 'customer'::character varying,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    howdi_id character varying(100),
    identity_uuid uuid DEFAULT gen_random_uuid(),
    master_id character varying(50),
    account_type_id bigint DEFAULT 1,
    account_status character varying(50) DEFAULT 'ACTIVE'::character varying,
    password_changed_at timestamp with time zone,
    password_enabled boolean DEFAULT true NOT NULL,
    CONSTRAINT users_passwordless_consistent CHECK (((password_hash IS NOT NULL) OR (password_enabled = false)))
);


--

-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner set by this disposable run
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--

-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner set by this disposable run
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--

-- Name: account_types id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.account_types ALTER COLUMN id SET DEFAULT nextval('public.account_types_id_seq'::regclass);


--

-- Name: payment_refunds id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_refunds ALTER COLUMN id SET DEFAULT nextval('public.payment_refunds_id_seq'::regclass);


--

-- Name: payment_transactions id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_transactions ALTER COLUMN id SET DEFAULT nextval('public.payment_transactions_id_seq'::regclass);


--

-- Name: shipment_exceptions id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.shipment_exceptions ALTER COLUMN id SET DEFAULT nextval('public.shipment_exceptions_id_seq'::regclass);


--

-- Name: user_security_events id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_security_events ALTER COLUMN id SET DEFAULT nextval('public.user_security_events_id_seq'::regclass);


--

-- Name: users id; Type: DEFAULT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--

-- Name: account_types account_types_code_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.account_types
    ADD CONSTRAINT account_types_code_key UNIQUE (code);


--

-- Name: account_types account_types_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.account_types
    ADD CONSTRAINT account_types_pkey PRIMARY KEY (id);


--

-- Name: commerce_delivery_resolution_cases commerce_delivery_resolution_cases_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_delivery_resolution_cases
    ADD CONSTRAINT commerce_delivery_resolution_cases_pkey PRIMARY KEY (id);


--

-- Name: commerce_delivery_resolution_cases commerce_delivery_resolution_cases_shipment_exception_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_delivery_resolution_cases
    ADD CONSTRAINT commerce_delivery_resolution_cases_shipment_exception_id_key UNIQUE (shipment_exception_id);


--

-- Name: commerce_delivery_resolution_events commerce_delivery_resolution_events_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_delivery_resolution_events
    ADD CONSTRAINT commerce_delivery_resolution_events_pkey PRIMARY KEY (id);


--

-- Name: commerce_document_sequences commerce_document_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_document_sequences
    ADD CONSTRAINT commerce_document_sequences_pkey PRIMARY KEY (document_type, seller_key, financial_year);


--

-- Name: commerce_fulfillment_events commerce_fulfillment_events_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_fulfillment_events
    ADD CONSTRAINT commerce_fulfillment_events_pkey PRIMARY KEY (id);


--

-- Name: commerce_order_resolution_limits commerce_order_resolution_limits_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_order_resolution_limits
    ADD CONSTRAINT commerce_order_resolution_limits_pkey PRIMARY KEY (root_order_id);


--

-- Name: commerce_order_tax_lines commerce_order_tax_lines_order_id_order_item_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_order_tax_lines
    ADD CONSTRAINT commerce_order_tax_lines_order_id_order_item_id_key UNIQUE (order_id, order_item_id);


--

-- Name: commerce_order_tax_lines commerce_order_tax_lines_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_order_tax_lines
    ADD CONSTRAINT commerce_order_tax_lines_pkey PRIMARY KEY (id);


--

-- Name: commerce_payment_attempts commerce_payment_attempts_attempt_code_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_payment_attempts
    ADD CONSTRAINT commerce_payment_attempts_attempt_code_key UNIQUE (attempt_code);


--

-- Name: commerce_payment_attempts commerce_payment_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_payment_attempts
    ADD CONSTRAINT commerce_payment_attempts_pkey PRIMARY KEY (id);


--

-- Name: commerce_replacement_events commerce_replacement_events_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_replacement_events
    ADD CONSTRAINT commerce_replacement_events_pkey PRIMARY KEY (id);


--

-- Name: commerce_resolution_decisions commerce_resolution_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_resolution_decisions
    ADD CONSTRAINT commerce_resolution_decisions_pkey PRIMARY KEY (id);


--

-- Name: commerce_resolution_finance_events commerce_resolution_finance_events_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_resolution_finance_events
    ADD CONSTRAINT commerce_resolution_finance_events_pkey PRIMARY KEY (id);


--

-- Name: commerce_tax_document_lines commerce_tax_document_lines_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_tax_document_lines
    ADD CONSTRAINT commerce_tax_document_lines_pkey PRIMARY KEY (id);


--

-- Name: commerce_tax_documents commerce_tax_documents_document_number_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_tax_documents
    ADD CONSTRAINT commerce_tax_documents_document_number_key UNIQUE (document_number);


--

-- Name: commerce_tax_documents commerce_tax_documents_order_id_vendor_profile_id_document__key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_tax_documents
    ADD CONSTRAINT commerce_tax_documents_order_id_vendor_profile_id_document__key UNIQUE (order_id, vendor_profile_id, document_type);


--

-- Name: commerce_tax_documents commerce_tax_documents_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.commerce_tax_documents
    ADD CONSTRAINT commerce_tax_documents_pkey PRIMARY KEY (id);


--

-- Name: howdi_auth_throttle howdi_auth_throttle_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.howdi_auth_throttle
    ADD CONSTRAINT howdi_auth_throttle_pkey PRIMARY KEY (scope, key_hash);


--

-- Name: howdi_connect_profiles howdi_connect_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.howdi_connect_profiles
    ADD CONSTRAINT howdi_connect_profiles_pkey PRIMARY KEY (user_id);


--

-- Name: learning_course_entitlements learning_course_entitlements_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.learning_course_entitlements
    ADD CONSTRAINT learning_course_entitlements_pkey PRIMARY KEY (id);


--

-- Name: learning_course_entitlements learning_course_entitlements_user_id_course_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.learning_course_entitlements
    ADD CONSTRAINT learning_course_entitlements_user_id_course_id_key UNIQUE (user_id, course_id);


--

-- Name: learning_courses learning_courses_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.learning_courses
    ADD CONSTRAINT learning_courses_pkey PRIMARY KEY (id);


--

-- Name: learning_skill_passport_evidence learning_skill_passport_evide_user_id_evidence_type_evidenc_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.learning_skill_passport_evidence
    ADD CONSTRAINT learning_skill_passport_evide_user_id_evidence_type_evidenc_key UNIQUE (user_id, evidence_type, evidence_ref);


--

-- Name: learning_skill_passport_evidence learning_skill_passport_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.learning_skill_passport_evidence
    ADD CONSTRAINT learning_skill_passport_evidence_pkey PRIMARY KEY (id);


--

-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--

-- Name: order_shipment_items order_shipment_items_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.order_shipment_items
    ADD CONSTRAINT order_shipment_items_pkey PRIMARY KEY (shipment_id, order_item_id);


--

-- Name: order_shipments order_shipments_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.order_shipments
    ADD CONSTRAINT order_shipments_pkey PRIMARY KEY (id);


--

-- Name: orders orders_order_number_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);


--

-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--

-- Name: payment_refunds payment_refunds_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_pkey PRIMARY KEY (id);


--

-- Name: payment_refunds payment_refunds_refund_code_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_refund_code_key UNIQUE (refund_code);


--

-- Name: payment_transactions payment_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_pkey PRIMARY KEY (id);


--

-- Name: payment_transactions payment_transactions_transaction_code_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_transaction_code_key UNIQUE (transaction_code);


--

-- Name: shipment_exceptions shipment_exceptions_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.shipment_exceptions
    ADD CONSTRAINT shipment_exceptions_pkey PRIMARY KEY (id);


--

-- Name: user_course_enrollments user_course_enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_course_enrollments
    ADD CONSTRAINT user_course_enrollments_pkey PRIMARY KEY (id);


--

-- Name: user_course_enrollments user_course_enrollments_user_id_course_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_course_enrollments
    ADD CONSTRAINT user_course_enrollments_user_id_course_id_key UNIQUE (user_id, course_id);


--

-- Name: user_learning_certificates user_learning_certificates_certificate_code_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_learning_certificates
    ADD CONSTRAINT user_learning_certificates_certificate_code_key UNIQUE (certificate_code);


--

-- Name: user_learning_certificates user_learning_certificates_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_learning_certificates
    ADD CONSTRAINT user_learning_certificates_pkey PRIMARY KEY (id);


--

-- Name: user_learning_certificates user_learning_certificates_user_id_course_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_learning_certificates
    ADD CONSTRAINT user_learning_certificates_user_id_course_id_key UNIQUE (user_id, course_id);


--

-- Name: user_security_events user_security_events_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_security_events
    ADD CONSTRAINT user_security_events_pkey PRIMARY KEY (id);


--

-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);


--

-- Name: user_sessions user_sessions_session_token_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_session_token_key UNIQUE (session_token);


--

-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--

-- Name: users users_howdi_id_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_howdi_id_key UNIQUE (howdi_id);


--

-- Name: users users_identity_uuid_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_identity_uuid_key UNIQUE (identity_uuid);


--

-- Name: users users_phone_key; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--

-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner set by this disposable run
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--

-- Name: commerce_delivery_resolution_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_delivery_resolution_order_idx ON public.commerce_delivery_resolution_events USING btree (order_id, created_at DESC);


--

-- Name: commerce_fulfillment_events_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_fulfillment_events_order_idx ON public.commerce_fulfillment_events USING btree (order_id, created_at DESC);


--

-- Name: commerce_order_tax_lines_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_order_tax_lines_order_idx ON public.commerce_order_tax_lines USING btree (order_id);


--

-- Name: commerce_payment_attempt_no_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX commerce_payment_attempt_no_uidx ON public.commerce_payment_attempts USING btree (order_id, attempt_no);


--

-- Name: commerce_payment_attempts_provider_event_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX commerce_payment_attempts_provider_event_uidx ON public.commerce_payment_attempts USING btree (provider, provider_event_id) WHERE (provider_event_id IS NOT NULL);


--

-- Name: commerce_replacement_case_order_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX commerce_replacement_case_order_uidx ON public.orders USING btree (replacement_case_id) WHERE (replacement_case_id IS NOT NULL);


--

-- Name: commerce_replacement_events_original_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_replacement_events_original_idx ON public.commerce_replacement_events USING btree (original_order_id, created_at DESC);


--

-- Name: commerce_resolution_case_refund_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX commerce_resolution_case_refund_uidx ON public.commerce_delivery_resolution_cases USING btree (payment_refund_id) WHERE (payment_refund_id IS NOT NULL);


--

-- Name: commerce_resolution_decisions_root_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_resolution_decisions_root_idx ON public.commerce_resolution_decisions USING btree (root_order_id, created_at DESC);


--

-- Name: commerce_resolution_finance_root_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_resolution_finance_root_idx ON public.commerce_resolution_finance_events USING btree (root_order_id, created_at DESC);


--

-- Name: commerce_tax_document_lines_doc_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_tax_document_lines_doc_idx ON public.commerce_tax_document_lines USING btree (document_id);


--

-- Name: commerce_tax_documents_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX commerce_tax_documents_order_idx ON public.commerce_tax_documents USING btree (order_id, issued_at DESC);


--

-- Name: commerce_tax_documents_refund_credit_uq; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX commerce_tax_documents_refund_credit_uq ON public.commerce_tax_documents USING btree (refund_id) WHERE ((refund_id IS NOT NULL) AND ((document_type)::text = 'CREDIT_NOTE'::text));


--

-- Name: howdi_auth_throttle_updated_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX howdi_auth_throttle_updated_idx ON public.howdi_auth_throttle USING btree (updated_at);


--

-- Name: howdi_connect_profiles_public_username_uq; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX howdi_connect_profiles_public_username_uq ON public.howdi_connect_profiles USING btree (lower((public_username)::text)) WHERE (public_username IS NOT NULL);


--

-- Name: idx_learning_course_entitlements_subscription; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX idx_learning_course_entitlements_subscription ON public.learning_course_entitlements USING btree (learning_subscription_id);


--

-- Name: idx_learning_course_entitlements_user; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX idx_learning_course_entitlements_user ON public.learning_course_entitlements USING btree (user_id, entitlement_status);


--

-- Name: idx_learning_skill_passport_user; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX idx_learning_skill_passport_user ON public.learning_skill_passport_evidence USING btree (user_id, verified_at DESC);


--

-- Name: idx_shipment_exceptions_shipment; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX idx_shipment_exceptions_shipment ON public.shipment_exceptions USING btree (shipment_id);


--

-- Name: idx_shipment_exceptions_status; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX idx_shipment_exceptions_status ON public.shipment_exceptions USING btree (status, opened_at DESC);


--

-- Name: order_items_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX order_items_order_idx ON public.order_items USING btree (order_id);


--

-- Name: order_items_variant_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX order_items_variant_idx ON public.order_items USING btree (variant_id);


--

-- Name: order_items_vendor_status_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX order_items_vendor_status_idx ON public.order_items USING btree (vendor_profile_id, fulfillment_status, created_at DESC);


--

-- Name: order_shipments_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX order_shipments_order_idx ON public.order_shipments USING btree (order_id, created_at);


--

-- Name: order_shipments_vendor_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX order_shipments_vendor_idx ON public.order_shipments USING btree (vendor_profile_id, status);


--

-- Name: orders_status_created_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX orders_status_created_idx ON public.orders USING btree (status, created_at DESC);


--

-- Name: orders_user_created_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX orders_user_created_idx ON public.orders USING btree (user_id, created_at DESC);


--

-- Name: payment_refunds_status_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX payment_refunds_status_idx ON public.payment_refunds USING btree (status, created_at DESC);


--

-- Name: payment_refunds_transaction_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX payment_refunds_transaction_idx ON public.payment_refunds USING btree (transaction_id, created_at DESC);


--

-- Name: payment_transactions_order_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX payment_transactions_order_idx ON public.payment_transactions USING btree (order_id, created_at DESC);


--

-- Name: payment_transactions_provider_event_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX payment_transactions_provider_event_uidx ON public.payment_transactions USING btree (provider, provider_event_id) WHERE ((provider_event_id IS NOT NULL) AND ((provider_event_id)::text <> ''::text));


--

-- Name: payment_transactions_provider_payment_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX payment_transactions_provider_payment_uidx ON public.payment_transactions USING btree (provider, provider_payment_id) WHERE ((provider_payment_id IS NOT NULL) AND ((provider_payment_id)::text <> ''::text));


--

-- Name: payment_transactions_status_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX payment_transactions_status_idx ON public.payment_transactions USING btree (status, created_at DESC);


--

-- Name: uq_open_exception_per_type; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX uq_open_exception_per_type ON public.shipment_exceptions USING btree (shipment_id, exception_type) WHERE ((status)::text = ANY (ARRAY[('OPEN'::character varying)::text, ('ACKNOWLEDGED'::character varying)::text]));


--

-- Name: user_security_events_user_created_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX user_security_events_user_created_idx ON public.user_security_events USING btree (user_id, created_at DESC);


--

-- Name: user_sessions_token_hash_uidx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX user_sessions_token_hash_uidx ON public.user_sessions USING btree (session_token_hash) WHERE (session_token_hash IS NOT NULL);


--

-- Name: user_sessions_user_active_idx; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE INDEX user_sessions_user_active_idx ON public.user_sessions USING btree (user_id, is_active);


--

-- Name: users_howdi_id_unique; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX users_howdi_id_unique ON public.users USING btree (howdi_id);


--

-- Name: users_identity_uuid_unique; Type: INDEX; Schema: public; Owner set by this disposable run
--

CREATE UNIQUE INDEX users_identity_uuid_unique ON public.users USING btree (identity_uuid);


--

-- Exact source definition: backend/works-v8-support.cjs, refs2() creation.
CREATE TABLE public.howdi_v8_refs2(
  entity_type VARCHAR(16) NOT NULL,
  entity_key VARCHAR(64) NOT NULL,
  public_code VARCHAR(24) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(entity_type, entity_key)
);

-- Source-verified current Shop/Learn compatibility additions used by the
-- authenticated PDF routes. They are limited to the selected tables.
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS attempt_no INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS expired_at TIMESTAMPTZ;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS retry_of_attempt_id UUID;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS inventory_released_at TIMESTAMPTZ;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS campaign_released_at TIMESTAMPTZ;
ALTER TABLE public.commerce_payment_attempts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.commerce_tax_documents ADD COLUMN IF NOT EXISTS document_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.commerce_tax_documents ADD COLUMN IF NOT EXISTS supersedes_document_id UUID;
ALTER TABLE public.commerce_tax_documents ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ;
ALTER TABLE public.commerce_tax_documents ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
ALTER TABLE public.commerce_tax_documents ADD COLUMN IF NOT EXISTS void_reason TEXT;

-- Stop being the owner role before any operator steps continue.
RESET ROLE;
