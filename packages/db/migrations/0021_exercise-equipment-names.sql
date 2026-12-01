-- Built-in exercise names: equipment moves to the end in brackets, e.g. Bench Press (Dumbbell).
-- Only rows still carrying the old built-in name are changed.
UPDATE "exercise" SET "name" = 'Advanced Windmill (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Advanced_Kettlebell_Windmill' AND "owner_id" IS NULL AND "name" = 'Advanced Kettlebell Windmill';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Alternate Incline Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Alternate_Incline_Dumbbell_Curl' AND "owner_id" IS NULL AND "name" = 'Alternate Incline Dumbbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Alternating Shoulder Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Alternating_Cable_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Alternating Cable Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Alternating Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Alternating_Kettlebell_Press' AND "owner_id" IS NULL AND "name" = 'Alternating Kettlebell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Alternating Row (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Alternating_Kettlebell_Row' AND "owner_id" IS NULL AND "name" = 'Alternating Kettlebell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Arnold Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Arnold_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Arnold Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Back Flyes (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Back_Flyes_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Back Flyes - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Assisted Pull-Up (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Assisted_Pull-Up' AND "owner_id" IS NULL AND "name" = 'Band Assisted Pull-Up';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Good Morning (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Good_Morning' AND "owner_id" IS NULL AND "name" = 'Band Good Morning';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Good Morning (Band, Pull Through)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Good_Morning_Pull_Through' AND "owner_id" IS NULL AND "name" = 'Band Good Morning (Pull Through)';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Adductions (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Hip_Adductions' AND "owner_id" IS NULL AND "name" = 'Band Hip Adductions';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Pull Apart (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Pull_Apart' AND "owner_id" IS NULL AND "name" = 'Band Pull Apart';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Skull Crusher (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Band_Skull_Crusher' AND "owner_id" IS NULL AND "name" = 'Band Skull Crusher';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Ab Rollout (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Ab_Rollout' AND "owner_id" IS NULL AND "name" = 'Barbell Ab Rollout';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Ab Rollout - On Knees (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Ab_Rollout_-_On_Knees' AND "owner_id" IS NULL AND "name" = 'Barbell Ab Rollout - On Knees';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Bench_Press_-_Medium_Grip' AND "owner_id" IS NULL AND "name" = 'Barbell Bench Press - Medium Grip';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bicep Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Curls Lying Against An Incline (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Curls_Lying_Against_An_Incline' AND "owner_id" IS NULL AND "name" = 'Barbell Curls Lying Against An Incline';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Deadlift (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Deadlift' AND "owner_id" IS NULL AND "name" = 'Barbell Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Full Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Full_Squat' AND "owner_id" IS NULL AND "name" = 'Barbell Full Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Glute Bridge (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Glute_Bridge' AND "owner_id" IS NULL AND "name" = 'Barbell Glute Bridge';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Guillotine Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Guillotine_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Barbell Guillotine Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hack Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Hack_Squat' AND "owner_id" IS NULL AND "name" = 'Barbell Hack Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Thrust (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Hip_Thrust' AND "owner_id" IS NULL AND "name" = 'Barbell Hip Thrust';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Incline_Bench_Press_-_Medium_Grip' AND "owner_id" IS NULL AND "name" = 'Barbell Incline Bench Press - Medium Grip';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Shoulder Raise (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Incline_Shoulder_Raise' AND "owner_id" IS NULL AND "name" = 'Barbell Incline Shoulder Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lunge (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Lunge' AND "owner_id" IS NULL AND "name" = 'Barbell Lunge';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rear Delt Row (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Rear_Delt_Row' AND "owner_id" IS NULL AND "name" = 'Barbell Rear Delt Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rollout from Bench (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Rollout_from_Bench' AND "owner_id" IS NULL AND "name" = 'Barbell Rollout from Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Calf Raise (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Seated_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Barbell Seated Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Barbell Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shrug (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Shrug' AND "owner_id" IS NULL AND "name" = 'Barbell Shrug';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shrug Behind The Back (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Shrug_Behind_The_Back' AND "owner_id" IS NULL AND "name" = 'Barbell Shrug Behind The Back';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Side Bend (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Side_Bend' AND "owner_id" IS NULL AND "name" = 'Barbell Side Bend';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Side Split Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Side_Split_Squat' AND "owner_id" IS NULL AND "name" = 'Barbell Side Split Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Squat' AND "owner_id" IS NULL AND "name" = 'Barbell Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squat To A Bench (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Squat_To_A_Bench' AND "owner_id" IS NULL AND "name" = 'Barbell Squat To A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Step Ups (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Step_Ups' AND "owner_id" IS NULL AND "name" = 'Barbell Step Ups';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Walking Lunge (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Barbell_Walking_Lunge' AND "owner_id" IS NULL AND "name" = 'Barbell Walking Lunge';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bench_Press_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Bench Press - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent-Arm Pullover (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent-Arm_Barbell_Pullover' AND "owner_id" IS NULL AND "name" = 'Bent-Arm Barbell Pullover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent-Arm Pullover (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent-Arm_Dumbbell_Pullover' AND "owner_id" IS NULL AND "name" = 'Bent-Arm Dumbbell Pullover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent Over Row (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent_Over_Barbell_Row' AND "owner_id" IS NULL AND "name" = 'Bent Over Barbell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent Over Rear Delt Raise With Head On Bench (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench' AND "owner_id" IS NULL AND "name" = 'Bent Over Dumbbell Rear Delt Raise With Head On Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent Over Row (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent_Over_Two-Dumbbell_Row' AND "owner_id" IS NULL AND "name" = 'Bent Over Two-Dumbbell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent Over Row With Palms In (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bent_Over_Two-Dumbbell_Row_With_Palms_In' AND "owner_id" IS NULL AND "name" = 'Bent Over Two-Dumbbell Row With Palms In';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bosu Ball Crunch With Side Bends (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Bosu_Ball_Cable_Crunch_With_Side_Bends' AND "owner_id" IS NULL AND "name" = 'Bosu Ball Cable Crunch With Side Bends';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Chest Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Cable Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Crossover (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Crossover' AND "owner_id" IS NULL AND "name" = 'Cable Crossover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Crunch (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Crunch' AND "owner_id" IS NULL AND "name" = 'Cable Crunch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Deadlifts (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Deadlifts' AND "owner_id" IS NULL AND "name" = 'Cable Deadlifts';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hammer Curls (Cable, Rope Attachment)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Hammer_Curls_-_Rope_Attachment' AND "owner_id" IS NULL AND "name" = 'Cable Hammer Curls - Rope Attachment';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Adduction (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Hip_Adduction' AND "owner_id" IS NULL AND "name" = 'Cable Hip Adduction';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Pushdown (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Incline_Pushdown' AND "owner_id" IS NULL AND "name" = 'Cable Incline Pushdown';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Triceps Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Incline_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Cable Incline Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Internal Rotation (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Internal_Rotation' AND "owner_id" IS NULL AND "name" = 'Cable Internal Rotation';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Iron Cross (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Iron_Cross' AND "owner_id" IS NULL AND "name" = 'Cable Iron Cross';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Judo Flip (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Judo_Flip' AND "owner_id" IS NULL AND "name" = 'Cable Judo Flip';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Triceps Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Lying_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Cable Lying Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Arm Tricep Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_One_Arm_Tricep_Extension' AND "owner_id" IS NULL AND "name" = 'Cable One Arm Tricep Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Preacher Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Preacher_Curl' AND "owner_id" IS NULL AND "name" = 'Cable Preacher Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rear Delt Fly (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Rear_Delt_Fly' AND "owner_id" IS NULL AND "name" = 'Cable Rear Delt Fly';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Crunch (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Reverse_Crunch' AND "owner_id" IS NULL AND "name" = 'Cable Reverse Crunch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rope Overhead Triceps Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Rope_Overhead_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Cable Rope Overhead Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rope Rear-Delt Rows (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Rope_Rear-Delt_Rows' AND "owner_id" IS NULL AND "name" = 'Cable Rope Rear-Delt Rows';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Russian Twists (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Russian_Twists' AND "owner_id" IS NULL AND "name" = 'Cable Russian Twists';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Crunch (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Seated_Crunch' AND "owner_id" IS NULL AND "name" = 'Cable Seated Crunch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Lateral Raise (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Seated_Lateral_Raise' AND "owner_id" IS NULL AND "name" = 'Cable Seated Lateral Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Cable Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shrugs (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Shrugs' AND "owner_id" IS NULL AND "name" = 'Cable Shrugs';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wrist Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cable_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Cable Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Calf Raises (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Calf_Raises_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Calf Raises - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Clean (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Clean' AND "owner_id" IS NULL AND "name" = 'Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Close-Grip_Barbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Close-Grip Barbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Close-Grip_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Close-Grip Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Press (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Close-Grip_EZ-Bar_Press' AND "owner_id" IS NULL AND "name" = 'Close-Grip EZ-Bar Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Curl (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Close-Grip_EZ_Bar_Curl' AND "owner_id" IS NULL AND "name" = 'Close-Grip EZ Bar Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Standing Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Close-Grip_Standing_Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Close-Grip Standing Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Cross Over (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Cross_Over_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Cross Over - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_Barbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Decline Barbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Bench Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_Dumbbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Decline Dumbbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Flyes (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_Dumbbell_Flyes' AND "owner_id" IS NULL AND "name" = 'Decline Dumbbell Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Decline Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Triceps Extension (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_EZ_Bar_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Decline EZ Bar Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Bench Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Decline_Smith_Press' AND "owner_id" IS NULL AND "name" = 'Decline Smith Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Double Alternating Hang Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Double_Kettlebell_Alternating_Hang_Clean' AND "owner_id" IS NULL AND "name" = 'Double Kettlebell Alternating Hang Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Double Jerk (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Double_Kettlebell_Jerk' AND "owner_id" IS NULL AND "name" = 'Double Kettlebell Jerk';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Double Push Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Double_Kettlebell_Push_Press' AND "owner_id" IS NULL AND "name" = 'Double Kettlebell Push Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Double Snatch (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Double_Kettlebell_Snatch' AND "owner_id" IS NULL AND "name" = 'Double Kettlebell Snatch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Double Windmill (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Double_Kettlebell_Windmill' AND "owner_id" IS NULL AND "name" = 'Double Kettlebell Windmill';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Alternate Bicep Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Alternate_Bicep_Curl' AND "owner_id" IS NULL AND "name" = 'Dumbbell Alternate Bicep Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Dumbbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press with Neutral Grip (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Bench_Press_with_Neutral_Grip' AND "owner_id" IS NULL AND "name" = 'Dumbbell Bench Press with Neutral Grip';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bicep Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Bicep_Curl' AND "owner_id" IS NULL AND "name" = 'Dumbbell Bicep Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Clean (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Clean' AND "owner_id" IS NULL AND "name" = 'Dumbbell Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Floor Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Floor_Press' AND "owner_id" IS NULL AND "name" = 'Dumbbell Floor Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Flyes (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Flyes' AND "owner_id" IS NULL AND "name" = 'Dumbbell Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Row (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Incline_Row' AND "owner_id" IS NULL AND "name" = 'Dumbbell Incline Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Shoulder Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Incline_Shoulder_Raise' AND "owner_id" IS NULL AND "name" = 'Dumbbell Incline Shoulder Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lunges (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Lunges' AND "owner_id" IS NULL AND "name" = 'Dumbbell Lunges';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying One-Arm Rear Lateral Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Lying_One-Arm_Rear_Lateral_Raise' AND "owner_id" IS NULL AND "name" = 'Dumbbell Lying One-Arm Rear Lateral Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Pronation (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Lying_Pronation' AND "owner_id" IS NULL AND "name" = 'Dumbbell Lying Pronation';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Rear Lateral Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Lying_Rear_Lateral_Raise' AND "owner_id" IS NULL AND "name" = 'Dumbbell Lying Rear Lateral Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Supination (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Lying_Supination' AND "owner_id" IS NULL AND "name" = 'Dumbbell Lying Supination';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Shoulder Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_One-Arm_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Dumbbell One-Arm Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_One-Arm_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Dumbbell One-Arm Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Upright Row (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_One-Arm_Upright_Row' AND "owner_id" IS NULL AND "name" = 'Dumbbell One-Arm Upright Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Prone Incline Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Prone_Incline_Curl' AND "owner_id" IS NULL AND "name" = 'Dumbbell Prone Incline Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Raise' AND "owner_id" IS NULL AND "name" = 'Dumbbell Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Rear Lunge (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Rear_Lunge' AND "owner_id" IS NULL AND "name" = 'Dumbbell Rear Lunge';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Scaption (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Scaption' AND "owner_id" IS NULL AND "name" = 'Dumbbell Scaption';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Box Jump (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Seated_Box_Jump' AND "owner_id" IS NULL AND "name" = 'Dumbbell Seated Box Jump';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated One-Leg Calf Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Seated_One-Leg_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Dumbbell Seated One-Leg Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Dumbbell Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shrug (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Shrug' AND "owner_id" IS NULL AND "name" = 'Dumbbell Shrug';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Side Bend (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Side_Bend' AND "owner_id" IS NULL AND "name" = 'Dumbbell Side Bend';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squat (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Squat' AND "owner_id" IS NULL AND "name" = 'Dumbbell Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squat To A Bench (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Squat_To_A_Bench' AND "owner_id" IS NULL AND "name" = 'Dumbbell Squat To A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Step Ups (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Step_Ups' AND "owner_id" IS NULL AND "name" = 'Dumbbell Step Ups';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Tricep Extension - Pronated Grip (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Dumbbell_Tricep_Extension_-Pronated_Grip' AND "owner_id" IS NULL AND "name" = 'Dumbbell Tricep Extension -Pronated Grip';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bicep Curl (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'EZ-Bar_Curl' AND "owner_id" IS NULL AND "name" = 'EZ-Bar Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Skullcrusher (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'EZ-Bar_Skullcrusher' AND "owner_id" IS NULL AND "name" = 'EZ-Bar Skullcrusher';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Elevated Rows (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Elevated_Cable_Rows' AND "owner_id" IS NULL AND "name" = 'Elevated Cable Rows';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Extended Range One-Arm Floor Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Extended_Range_One-Arm_Kettlebell_Floor_Press' AND "owner_id" IS NULL AND "name" = 'Extended Range One-Arm Kettlebell Floor Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'External Rotation (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'External_Rotation' AND "owner_id" IS NULL AND "name" = 'External Rotation';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'External Rotation (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'External_Rotation_with_Band' AND "owner_id" IS NULL AND "name" = 'External Rotation with Band';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'External Rotation (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'External_Rotation_with_Cable' AND "owner_id" IS NULL AND "name" = 'External Rotation with Cable';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Flat Bench Flyes (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Flat_Bench_Cable_Flyes' AND "owner_id" IS NULL AND "name" = 'Flat Bench Cable Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Flexor Incline Curls (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Flexor_Incline_Dumbbell_Curls' AND "owner_id" IS NULL AND "name" = 'Flexor Incline Dumbbell Curls';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Floor Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Floor_Press' AND "owner_id" IS NULL AND "name" = 'Floor Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Barbell_Squat' AND "owner_id" IS NULL AND "name" = 'Front Barbell Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Squat To A Bench (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Barbell_Squat_To_A_Bench' AND "owner_id" IS NULL AND "name" = 'Front Barbell Squat To A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Raise (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Cable_Raise' AND "owner_id" IS NULL AND "name" = 'Front Cable Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Dumbbell_Raise' AND "owner_id" IS NULL AND "name" = 'Front Dumbbell Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Incline Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Incline_Dumbbell_Raise' AND "owner_id" IS NULL AND "name" = 'Front Incline Dumbbell Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Squat (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Squats_With_Two_Kettlebells' AND "owner_id" IS NULL AND "name" = 'Front Squats With Two Kettlebells';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Front Two-Arm Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Front_Two-Dumbbell_Raise' AND "owner_id" IS NULL AND "name" = 'Front Two-Dumbbell Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Good Morning (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Good_Morning' AND "owner_id" IS NULL AND "name" = 'Good Morning';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hack Squat (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hack_Squat' AND "owner_id" IS NULL AND "name" = 'Hack Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hammer Curls (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hammer_Curls' AND "owner_id" IS NULL AND "name" = 'Hammer Curls';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hang Clean (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hang_Clean' AND "owner_id" IS NULL AND "name" = 'Hang Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'High Curls (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'High_Cable_Curls' AND "owner_id" IS NULL AND "name" = 'High Cable Curls';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Extension (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hip_Extension_with_Bands' AND "owner_id" IS NULL AND "name" = 'Hip Extension with Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Flexion (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hip_Flexion_with_Band' AND "owner_id" IS NULL AND "name" = 'Hip Flexion with Band';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Lift (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Hip_Lift_with_Band' AND "owner_id" IS NULL AND "name" = 'Hip Lift with Band';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Triceps Extension (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Barbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Incline Barbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Chest Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Cable_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Incline Cable Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Flye (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Cable_Flye' AND "owner_id" IS NULL AND "name" = 'Incline Cable Flye';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Bench With Palms Facing In (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Dumbbell_Bench_With_Palms_Facing_In' AND "owner_id" IS NULL AND "name" = 'Incline Dumbbell Bench With Palms Facing In';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Dumbbell_Curl' AND "owner_id" IS NULL AND "name" = 'Incline Dumbbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Flyes (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Dumbbell_Flyes' AND "owner_id" IS NULL AND "name" = 'Incline Dumbbell Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Flyes - With A Twist (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Dumbbell_Flyes_-_With_A_Twist' AND "owner_id" IS NULL AND "name" = 'Incline Dumbbell Flyes - With A Twist';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Incline_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Incline Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Internal Rotation (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Internal_Rotation_with_Band' AND "owner_id" IS NULL AND "name" = 'Internal Rotation with Band';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Iron Cross (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Iron_Cross' AND "owner_id" IS NULL AND "name" = 'Iron Cross';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Arnold Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Arnold_Press' AND "owner_id" IS NULL AND "name" = 'Kettlebell Arnold Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Dead Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Dead_Clean' AND "owner_id" IS NULL AND "name" = 'Kettlebell Dead Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Figure 8 (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Figure_8' AND "owner_id" IS NULL AND "name" = 'Kettlebell Figure 8';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Halo (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Halo' AND "owner_id" IS NULL AND "name" = 'Kettlebell Halo';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Halo with Overhead Extension (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Halo_With_Overhead_Extension' AND "owner_id" IS NULL AND "name" = 'Kettlebell Halo with Overhead Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hang Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Hang_Clean' AND "owner_id" IS NULL AND "name" = 'Kettlebell Hang Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Legged Deadlift (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_One-Legged_Deadlift' AND "owner_id" IS NULL AND "name" = 'Kettlebell One-Legged Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Overhead Triceps Extension (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Overhead_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Kettlebell Overhead Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Pass Between The Legs (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Pass_Between_The_Legs' AND "owner_id" IS NULL AND "name" = 'Kettlebell Pass Between The Legs';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Pirate Ships (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Pirate_Ships' AND "owner_id" IS NULL AND "name" = 'Kettlebell Pirate Ships';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Pistol Squat (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Pistol_Squat' AND "owner_id" IS NULL AND "name" = 'Kettlebell Pistol Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Seated_Press' AND "owner_id" IS NULL AND "name" = 'Kettlebell Seated Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seesaw Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Seesaw_Press' AND "owner_id" IS NULL AND "name" = 'Kettlebell Seesaw Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Sumo High Pull (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Sumo_High_Pull' AND "owner_id" IS NULL AND "name" = 'Kettlebell Sumo High Pull';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Thruster (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Thruster' AND "owner_id" IS NULL AND "name" = 'Kettlebell Thruster';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Turkish Get-Up (Kettlebell, Lunge style)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Turkish_Get-Up_Lunge_style' AND "owner_id" IS NULL AND "name" = 'Kettlebell Turkish Get-Up (Lunge style)';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Turkish Get-Up (Kettlebell, Squat style)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Turkish_Get-Up_Squat_style' AND "owner_id" IS NULL AND "name" = 'Kettlebell Turkish Get-Up (Squat style)';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Windmill (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kettlebell_Windmill' AND "owner_id" IS NULL AND "name" = 'Kettlebell Windmill';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Kneeling Crunch With Alternating Oblique Twists (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kneeling_Cable_Crunch_With_Alternating_Oblique_Twists' AND "owner_id" IS NULL AND "name" = 'Kneeling Cable Crunch With Alternating Oblique Twists';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Kneeling Triceps Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Kneeling_Cable_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Kneeling Cable Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lateral Raise (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lateral_Raise_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Lateral Raise - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Leg Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leg_Press' AND "owner_id" IS NULL AND "name" = 'Leg Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Chest Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Leverage Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Deadlift (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Deadlift' AND "owner_id" IS NULL AND "name" = 'Leverage Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Chest Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Decline_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Leverage Decline Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'High Row (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_High_Row' AND "owner_id" IS NULL AND "name" = 'Leverage High Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Chest Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Incline_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Leverage Incline Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Iso Row (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Iso_Row' AND "owner_id" IS NULL AND "name" = 'Leverage Iso Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Leverage Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shrug (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Leverage_Shrug' AND "owner_id" IS NULL AND "name" = 'Leverage Shrug';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Low Crossover (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Low_Cable_Crossover' AND "owner_id" IS NULL AND "name" = 'Low Cable Crossover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Low Triceps Extension (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Low_Cable_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Low Cable Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Cable_Curl' AND "owner_id" IS NULL AND "name" = 'Lying Cable Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Cambered Row (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Cambered_Barbell_Row' AND "owner_id" IS NULL AND "name" = 'Lying Cambered Barbell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Close-Grip Triceps Extension Behind The Head (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head' AND "owner_id" IS NULL AND "name" = 'Lying Close-Grip Barbell Triceps Extension Behind The Head';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Close-Grip Triceps Press To Chin (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Close-Grip_Barbell_Triceps_Press_To_Chin' AND "owner_id" IS NULL AND "name" = 'Lying Close-Grip Barbell Triceps Press To Chin';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Tricep Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Dumbbell_Tricep_Extension' AND "owner_id" IS NULL AND "name" = 'Lying Dumbbell Tricep Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying High Bench Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_High_Bench_Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Lying High Bench Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Squat (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Machine_Squat' AND "owner_id" IS NULL AND "name" = 'Lying Machine Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Lying Supine Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Lying_Supine_Dumbbell_Curl' AND "owner_id" IS NULL AND "name" = 'Lying Supine Dumbbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Machine_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Machine Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bicep Curl (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Machine_Bicep_Curl' AND "owner_id" IS NULL AND "name" = 'Machine Bicep Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Preacher Curls (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Machine_Preacher_Curls' AND "owner_id" IS NULL AND "name" = 'Machine Preacher Curls';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder (Military) Press (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Machine_Shoulder_Military_Press' AND "owner_id" IS NULL AND "name" = 'Machine Shoulder (Military) Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Triceps Extension (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Machine_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Machine Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Row (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Dumbbell_Row' AND "owner_id" IS NULL AND "name" = 'One-Arm Dumbbell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Flat Bench Flye (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Flat_Bench_Dumbbell_Flye' AND "owner_id" IS NULL AND "name" = 'One-Arm Flat Bench Dumbbell Flye';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm High-Pulley Side Bends (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_High-Pulley_Cable_Side_Bends' AND "owner_id" IS NULL AND "name" = 'One-Arm High-Pulley Cable Side Bends';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Clean' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Clean and Jerk (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Clean_and_Jerk' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Clean and Jerk';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Floor Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Floor_Press' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Floor Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Jerk (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Jerk' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Jerk';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Military Press To The Side (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Military_Press_To_The_Side' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Military Press To The Side';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Para Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Para_Press' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Para Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Push Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Push_Press' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Push Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Row (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Row' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Snatch (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Snatch' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Snatch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Split Jerk (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Split_Jerk' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Split Jerk';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Split Snatch (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Split_Snatch' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Split Snatch';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Swings (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Kettlebell_Swings' AND "owner_id" IS NULL AND "name" = 'One-Arm Kettlebell Swings';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Open Palm Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Open_Palm_Kettlebell_Clean' AND "owner_id" IS NULL AND "name" = 'One-Arm Open Palm Kettlebell Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Overhead Squats (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Arm_Overhead_Kettlebell_Squats' AND "owner_id" IS NULL AND "name" = 'One-Arm Overhead Kettlebell Squats';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Legged Kickback (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One-Legged_Cable_Kickback' AND "owner_id" IS NULL AND "name" = 'One-Legged Cable Kickback';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Arm Bench Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One_Arm_Dumbbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'One Arm Dumbbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Arm Preacher Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One_Arm_Dumbbell_Preacher_Curl' AND "owner_id" IS NULL AND "name" = 'One Arm Dumbbell Preacher Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Arm Pronated Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One_Arm_Pronated_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'One Arm Pronated Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Arm Supinated Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One_Arm_Supinated_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'One Arm Supinated Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One Leg Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'One_Leg_Barbell_Squat' AND "owner_id" IS NULL AND "name" = 'One Leg Barbell Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Open Palm Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Open_Palm_Kettlebell_Clean' AND "owner_id" IS NULL AND "name" = 'Open Palm Kettlebell Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Overhead Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Overhead_Cable_Curl' AND "owner_id" IS NULL AND "name" = 'Overhead Cable Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Palms-Down Wrist Curl Over A Bench (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Palms-Down_Dumbbell_Wrist_Curl_Over_A_Bench' AND "owner_id" IS NULL AND "name" = 'Palms-Down Dumbbell Wrist Curl Over A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Palms-Down Wrist Curl Over A Bench (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Palms-Down_Wrist_Curl_Over_A_Bench' AND "owner_id" IS NULL AND "name" = 'Palms-Down Wrist Curl Over A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Palms-Up Wrist Curl Over A Bench (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Palms-Up_Barbell_Wrist_Curl_Over_A_Bench' AND "owner_id" IS NULL AND "name" = 'Palms-Up Barbell Wrist Curl Over A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Palms-Up Wrist Curl Over A Bench (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Palms-Up_Dumbbell_Wrist_Curl_Over_A_Bench' AND "owner_id" IS NULL AND "name" = 'Palms-Up Dumbbell Wrist Curl Over A Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Plie Squat (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Plie_Dumbbell_Squat' AND "owner_id" IS NULL AND "name" = 'Plie Dumbbell Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Preacher Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Preacher_Curl' AND "owner_id" IS NULL AND "name" = 'Preacher Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Preacher Hammer Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Preacher_Hammer_Dumbbell_Curl' AND "owner_id" IS NULL AND "name" = 'Preacher Hammer Dumbbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Reverse_Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Reverse Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Preacher Curls (EZ Bar)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Reverse_Barbell_Preacher_Curls' AND "owner_id" IS NULL AND "name" = 'Reverse Barbell Preacher Curls';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Reverse_Cable_Curl' AND "owner_id" IS NULL AND "name" = 'Reverse Cable Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Flyes (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Reverse_Flyes' AND "owner_id" IS NULL AND "name" = 'Reverse Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Flyes (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Reverse_Machine_Flyes' AND "owner_id" IS NULL AND "name" = 'Reverse Machine Flyes';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Romanian Deadlift (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Romanian_Deadlift' AND "owner_id" IS NULL AND "name" = 'Romanian Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Hamstring Curl (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Band_Hamstring_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Band Hamstring Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Military Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Barbell_Military_Press' AND "owner_id" IS NULL AND "name" = 'Seated Barbell Military Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Twist (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Barbell_Twist' AND "owner_id" IS NULL AND "name" = 'Seated Barbell Twist';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Bent-Over One-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Bent-Over_One-Arm_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Seated Bent-Over One-Arm Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Bent-Over Two-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Bent-Over_Two-Arm_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Seated Bent-Over Two-Arm Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Rows (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Cable_Rows' AND "owner_id" IS NULL AND "name" = 'Seated Cable Rows';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Shoulder Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Cable_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Seated Cable Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Calf Raise (Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Seated Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Close-Grip Concentration Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Close-Grip_Concentration_Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Close-Grip Concentration Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Dumbbell_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Dumbbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Inner Biceps Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Dumbbell_Inner_Biceps_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Dumbbell Inner Biceps Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Palms-Down Wrist Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Dumbbell_Palms-Down_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Dumbbell Palms-Down Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Palms-Up Wrist Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Dumbbell_Palms-Up_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Dumbbell Palms-Up Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Seated Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated One-Arm Palms-Down Wrist Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_One-Arm_Dumbbell_Palms-Down_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated One-Arm Dumbbell Palms-Down Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated One-Arm Palms-Up Wrist Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_One-Arm_Dumbbell_Palms-Up_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated One-Arm Dumbbell Palms-Up Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated One-arm Pulley Rows (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_One-arm_Cable_Pulley_Rows' AND "owner_id" IS NULL AND "name" = 'Seated One-arm Cable Pulley Rows';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Palm-Up Wrist Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Palm-Up_Barbell_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Palm-Up Barbell Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Seated Palms-Down Wrist Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Seated_Palms-Down_Barbell_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Seated Palms-Down Barbell Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Shoulder Press (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Shoulder_Press_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Shoulder Press - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Single-Arm Crossover (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Single-Arm_Cable_Crossover' AND "owner_id" IS NULL AND "name" = 'Single-Arm Cable Crossover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Single Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Single_Dumbbell_Raise' AND "owner_id" IS NULL AND "name" = 'Single Dumbbell Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Shoulder Raise (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Incline_Shoulder_Raise' AND "owner_id" IS NULL AND "name" = 'Smith Incline Shoulder Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Behind the Back Shrug (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Behind_the_Back_Shrug' AND "owner_id" IS NULL AND "name" = 'Smith Machine Behind the Back Shrug';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bench Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Bent Over Row (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Bent_Over_Row' AND "owner_id" IS NULL AND "name" = 'Smith Machine Bent Over Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Calf Raise (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Smith Machine Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Close-Grip Bench Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Close-Grip_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Close-Grip Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Decline Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Decline_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Decline Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hang Power Clean (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Hang_Power_Clean' AND "owner_id" IS NULL AND "name" = 'Smith Machine Hang Power Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Hip Raise (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Hip_Raise' AND "owner_id" IS NULL AND "name" = 'Smith Machine Hip Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Incline Bench Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Incline_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Incline Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Leg Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Leg_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Leg Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'One-Arm Upright Row (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_One-Arm_Upright_Row' AND "owner_id" IS NULL AND "name" = 'Smith Machine One-Arm Upright Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Overhead Shoulder Press (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Overhead_Shoulder_Press' AND "owner_id" IS NULL AND "name" = 'Smith Machine Overhead Shoulder Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Pistol Squat (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Pistol_Squat' AND "owner_id" IS NULL AND "name" = 'Smith Machine Pistol Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Reverse Calf Raises (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Reverse_Calf_Raises' AND "owner_id" IS NULL AND "name" = 'Smith Machine Reverse Calf Raises';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squat (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Squat' AND "owner_id" IS NULL AND "name" = 'Smith Machine Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Stiff-Legged Deadlift (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Stiff-Legged_Deadlift' AND "owner_id" IS NULL AND "name" = 'Smith Machine Stiff-Legged Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Upright Row (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Machine_Upright_Row' AND "owner_id" IS NULL AND "name" = 'Smith Machine Upright Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Single-Leg Split Squat (Smith Machine)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Smith_Single-Leg_Split_Squat' AND "owner_id" IS NULL AND "name" = 'Smith Single-Leg Split Squat';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Speed Overhead Triceps (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Speed_Band_Overhead_Triceps' AND "owner_id" IS NULL AND "name" = 'Speed Band Overhead Triceps';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Split Squat (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Split_Squat_with_Dumbbells' AND "owner_id" IS NULL AND "name" = 'Split Squat with Dumbbells';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Squats (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Squats_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Squats - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Alternating Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Alternating_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Standing Alternating Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Calf Raise (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Barbell_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Standing Barbell Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Press Behind Neck (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Barbell_Press_Behind_Neck' AND "owner_id" IS NULL AND "name" = 'Standing Barbell Press Behind Neck';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Bent-Over One-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Bent-Over_One-Arm_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Standing Bent-Over One-Arm Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Bent-Over Two-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Bent-Over_Two-Arm_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Standing Bent-Over Two-Arm Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Biceps Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Biceps_Cable_Curl' AND "owner_id" IS NULL AND "name" = 'Standing Biceps Cable Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Chest Press (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Cable_Chest_Press' AND "owner_id" IS NULL AND "name" = 'Standing Cable Chest Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Lift (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Cable_Lift' AND "owner_id" IS NULL AND "name" = 'Standing Cable Lift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Wood Chop (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Cable_Wood_Chop' AND "owner_id" IS NULL AND "name" = 'Standing Cable Wood Chop';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Calf Raise (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Calf_Raise' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Calf Raise';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Reverse Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Reverse_Curl' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Reverse Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Straight-Arm Front Delt Raise Above Head (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Straight-Arm_Front_Delt_Raise_Above_Head' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Straight-Arm Front Delt Raise Above Head';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Upright Row (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Dumbbell_Upright_Row' AND "owner_id" IS NULL AND "name" = 'Standing Dumbbell Upright Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Front Raise Over Head (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Front_Barbell_Raise_Over_Head' AND "owner_id" IS NULL AND "name" = 'Standing Front Barbell Raise Over Head';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing One-Arm Curl (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_One-Arm_Cable_Curl' AND "owner_id" IS NULL AND "name" = 'Standing One-Arm Cable Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing One-Arm Curl Over Incline Bench (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_One-Arm_Dumbbell_Curl_Over_Incline_Bench' AND "owner_id" IS NULL AND "name" = 'Standing One-Arm Dumbbell Curl Over Incline Bench';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing One-Arm Triceps Extension (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_One-Arm_Dumbbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Standing One-Arm Dumbbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Overhead Triceps Extension (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Overhead_Barbell_Triceps_Extension' AND "owner_id" IS NULL AND "name" = 'Standing Overhead Barbell Triceps Extension';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Palm-In One-Arm Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Palm-In_One-Arm_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Standing Palm-In One-Arm Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Palms-In Press (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Palms-In_Dumbbell_Press' AND "owner_id" IS NULL AND "name" = 'Standing Palms-In Dumbbell Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Standing Palms-Up Behind The Back Wrist Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Standing_Palms-Up_Barbell_Behind_The_Back_Wrist_Curl' AND "owner_id" IS NULL AND "name" = 'Standing Palms-Up Barbell Behind The Back Wrist Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Stiff-Legged Deadlift (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Stiff-Legged_Barbell_Deadlift' AND "owner_id" IS NULL AND "name" = 'Stiff-Legged Barbell Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Stiff-Legged Deadlift (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Stiff-Legged_Dumbbell_Deadlift' AND "owner_id" IS NULL AND "name" = 'Stiff-Legged Dumbbell Deadlift';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Stiff Leg Good Morning (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Stiff_Leg_Barbell_Good_Morning' AND "owner_id" IS NULL AND "name" = 'Stiff Leg Barbell Good Morning';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Straight-Arm Pullover (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Straight-Arm_Dumbbell_Pullover' AND "owner_id" IS NULL AND "name" = 'Straight-Arm Dumbbell Pullover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Tricep Kickback (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Tricep_Dumbbell_Kickback' AND "owner_id" IS NULL AND "name" = 'Tricep Dumbbell Kickback';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Two-Arm Preacher Curl (Dumbbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Two-Arm_Dumbbell_Preacher_Curl' AND "owner_id" IS NULL AND "name" = 'Two-Arm Dumbbell Preacher Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Two-Arm Clean (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Two-Arm_Kettlebell_Clean' AND "owner_id" IS NULL AND "name" = 'Two-Arm Kettlebell Clean';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Two-Arm Jerk (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Two-Arm_Kettlebell_Jerk' AND "owner_id" IS NULL AND "name" = 'Two-Arm Kettlebell Jerk';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Two-Arm Military Press (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Two-Arm_Kettlebell_Military_Press' AND "owner_id" IS NULL AND "name" = 'Two-Arm Kettlebell Military Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Two-Arm Row (Kettlebell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Two-Arm_Kettlebell_Row' AND "owner_id" IS NULL AND "name" = 'Two-Arm Kettlebell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Underhand Pulldowns (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Underhand_Cable_Pulldowns' AND "owner_id" IS NULL AND "name" = 'Underhand Cable Pulldowns';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Upright Row (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Upright_Barbell_Row' AND "owner_id" IS NULL AND "name" = 'Upright Barbell Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Upright Row (Cable)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Upright_Cable_Row' AND "owner_id" IS NULL AND "name" = 'Upright Cable Row';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Upright Row (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Upright_Row_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Upright Row - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Weighted Sit-Ups (Band)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Weighted_Sit-Ups_-_With_Bands' AND "owner_id" IS NULL AND "name" = 'Weighted Sit-Ups - With Bands';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wide-Grip Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Wide-Grip_Barbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Wide-Grip Barbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wide-Grip Decline Bench Press (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Wide-Grip_Decline_Barbell_Bench_Press' AND "owner_id" IS NULL AND "name" = 'Wide-Grip Decline Barbell Bench Press';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wide-Grip Decline Pullover (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Wide-Grip_Decline_Barbell_Pullover' AND "owner_id" IS NULL AND "name" = 'Wide-Grip Decline Barbell Pullover';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wide-Grip Standing Curl (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Wide-Grip_Standing_Barbell_Curl' AND "owner_id" IS NULL AND "name" = 'Wide-Grip Standing Barbell Curl';
--> statement-breakpoint
UPDATE "exercise" SET "name" = 'Wide Stance Squat (Barbell)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Wide_Stance_Barbell_Squat' AND "owner_id" IS NULL AND "name" = 'Wide Stance Barbell Squat';
