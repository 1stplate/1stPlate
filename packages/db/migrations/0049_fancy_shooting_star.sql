CREATE TABLE "coach_chat_client" (
	"chat_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	CONSTRAINT "coach_chat_client_chat_id_link_id_pk" PRIMARY KEY("chat_id","link_id")
);
--> statement-breakpoint
ALTER TABLE "coach_chat_client" ADD CONSTRAINT "coach_chat_client_chat_id_coach_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."coach_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_chat_client" ADD CONSTRAINT "coach_chat_client_link_id_person_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."person_link"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coach_chat_client_link_id_index" ON "coach_chat_client" USING btree ("link_id");