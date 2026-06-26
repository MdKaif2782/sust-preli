-- CreateTable
CREATE TABLE "ticket_analysis" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "complaint" TEXT NOT NULL,
    "language" TEXT,
    "channel" TEXT,
    "user_type" TEXT,
    "campaign_context" TEXT,
    "transaction_history" JSONB NOT NULL,
    "metadata" JSONB,
    "relevant_transaction_id" TEXT,
    "evidence_verdict" TEXT NOT NULL,
    "case_type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "agent_summary" TEXT NOT NULL,
    "recommended_next_action" TEXT NOT NULL,
    "customer_reply" TEXT NOT NULL,
    "human_review_required" BOOLEAN NOT NULL,
    "confidence" DOUBLE PRECISION,
    "reason_codes" TEXT[],
    "safety_flags" JSONB,
    "engine_mode" TEXT NOT NULL DEFAULT 'rules',
    "llm_used" BOOLEAN NOT NULL DEFAULT false,
    "processing_ms" INTEGER,
    "schema_version" TEXT NOT NULL DEFAULT '1.0',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_analysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ticket_analysis_ticket_id_idx" ON "ticket_analysis"("ticket_id");

-- CreateIndex
CREATE INDEX "ticket_analysis_created_at_idx" ON "ticket_analysis"("created_at");

-- CreateIndex
CREATE INDEX "ticket_analysis_case_type_idx" ON "ticket_analysis"("case_type");
