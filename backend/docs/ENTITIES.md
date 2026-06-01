# Entities (Full)

## AppBaseEntity
Source: `src/common/base/entities/app-base.entity.ts`

Entity: default

Fields
- `id`: `string` (@PrimaryGeneratedColumn('uuid'))
- `createdAt`: `Date` (@CreateDateColumn({ name: 'created_at', type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }))
- `deletedAt`: `Date | null` (@DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true }))

## Feedback
Source: `src/modules/feedback/entities/feedback.entity.ts`

Entity: 'feedbacks'

Fields
- `rated`: `number | null` (@Column({ type: 'int', nullable: true }))
- `type`: `FeedbackType | null` (@Column({ type: 'enum', enum: FeedbackType, enumName: 'feedback_type_enum', nullable: true }))
- `content`: `string | null` (@Column({ type: 'text', nullable: true }))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@ManyToOne(() => User, (user) => user.feedbacks, { onDelete: 'CASCADE' }))

## Session
Source: `src/modules/session/entities/session.entity.ts`

Entity: 'sessions'

Fields
- `refreshTokenHash`: `string` (@Column({ name: 'refresh_token_hash', type: 'varchar' }))
- `isRevoked`: `boolean` (@Column({ name: 'is_revoked', type: 'boolean', default: false }))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `deviceId`: `string` (@Column({ name: 'device_id', type: 'uuid', nullable: true }))
- `user`: `User` (@ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' }))
- `device`: `Device` (@ManyToOne(() => Device, (device) => device.sessions, { onDelete: 'SET NULL' }))

## User
Source: `src/modules/user/entities/user.entity.ts`

Entity: 'users'

Fields
- `email`: `string | null` (@Column({ type: 'varchar', nullable: true }))
- `passwordHash`: `string | null` (@Column({ name: 'password_hash', type: 'varchar', select: false, nullable: true }))
- `deviceId`: `string | null` (@Column({ name: 'device_id', type: 'varchar', nullable: true }))
- `firebaseUid`: `string | null` (@Column({ name: 'firebase_uid', type: 'varchar', nullable: true }))
- `name`: `string | null` (@Column({ type: 'varchar', length: 120, nullable: true }))
- `avatarUrl`: `string | null` (@Column({ name: 'avatar_url', type: 'varchar', length: 500, nullable: true }))
- `lastLoginAt`: `Date | null` (@Column({ name: 'last_login_at', type: 'timestamptz', nullable: true }))
- `nativeLanguage`: `string | null` (@Column({ name: 'native_language', type: 'varchar', length: 50, nullable: true }))
- `balance`: `string` (@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 }))
- `name`: `'response_length',` (@Column({)
- `selectedCharacterId`: `string | null` (@Column({ name: 'selected_character_id', type: 'uuid', nullable: true }))
- `name`: `'payment_status',` (@Column({)
- `paymentUpdatedAt`: `Date | null` (@Column({ name: 'payment_updated_at', type: 'timestamptz', nullable: true }))
- `selectedCharacter`: `Character | null` (@ManyToOne(() => Character, { nullable: true }))
- `profile`: `Profile` (@OneToOne(() => Profile, (profile) => profile.user, { cascade: true }))
- `survey`: `Survey` (@OneToOne(() => Survey, (survey) => survey.user, { cascade: true }))
- `ownedCharacters`: `UserCharacterOwnership[]` (@OneToMany(() => UserCharacterOwnership, (ownership) => ownership.user))
- `feedbacks`: `Feedback[]` (@OneToMany(() => Feedback, (feedback) => feedback.user))
- `reports`: `Report[]` (@OneToMany(() => Report, (report) => report.user))
- `sessions`: `Session[]` (@OneToMany(() => Session, (session) => session.user))
- `devices`: `Device[]` (@OneToMany(() => Device, (device) => device.user))
- `progressHistories`: `UserProgressHistory[]` (@OneToMany(() => UserProgressHistory, (history) => history.user))
- `historiesRoleplay`: `HistoryRoleplayLivekit[]` (@OneToMany(() => HistoryRoleplayLivekit, (history) => history.user))

## UserEvaluationSummary
Source: `src/modules/evaluation/entities/user-evaluation-summary.entity.ts`

Entity: 'user_evaluation_summaries'

Fields
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar', unique: true }))
- `totalScore`: `number | null` (@Column({ name: 'total_score', type: 'float', nullable: true }))
- `name`: `'mapped_level',` (@Column({)
- `dimensions`: `Record<string, unknown> | null` (@Column({ name: 'dimensions', type: 'jsonb', nullable: true }))
- `latestSources`: `Record<string, unknown> | null` (@Column({ name: 'latest_sources', type: 'jsonb', nullable: true }))

## LessonEvaluationSummary
Source: `src/modules/evaluation/entities/lesson-evaluation-summary.entity.ts`

Entity: 'lesson_evaluation_summaries'

Fields
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `lessonId`: `number` (@Column({ name: 'lesson_id', type: 'int' }))
- `learningScore`: `number | null` (@Column({ name: 'learning_score', type: 'float', nullable: true }))
- `speakScore`: `number | null` (@Column({ name: 'speak_score', type: 'float', nullable: true }))
- `roleplayScore`: `number | null` (@Column({ name: 'roleplay_score', type: 'float', nullable: true }))
- `totalEvaluationScore`: `number | null` (@Column({ name: 'total_evaluation_score', type: 'float', nullable: true }))
- `name`: `'mapped_level',` (@Column({)
- `dimensions`: `Record<string, unknown> | null` (@Column({ name: 'dimensions', type: 'jsonb', nullable: true }))

## EvaluationHistory
Source: `src/modules/evaluation/entities/evaluation-history.entity.ts`

Entity: 'evaluation_histories'

Fields
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `lessonId`: `number | null` (@Column({ name: 'lesson_id', type: 'int', nullable: true }))
- `wordId`: `number | null` (@Column({ name: 'word_id', type: 'int', nullable: true }))
- `name`: `'step_type',` (@Column({)
- `name`: `'evaluation_type',` (@Column({)
- `name`: `'mode',` (@Column({)
- `referenceText`: `string | null` (@Column({ name: 'reference_text', type: 'text', nullable: true }))
- `recognizedText`: `string | null` (@Column({ name: 'recognized_text', type: 'text', nullable: true }))
- `audioFileName`: `string | null` (@Column({ name: 'audio_file_name', type: 'varchar', nullable: true }))
- `pronunciationScore`: `number | null` (@Column({ name: 'pronunciation_score', type: 'float', nullable: true }))
- `accuracyScore`: `number | null` (@Column({ name: 'accuracy_score', type: 'float', nullable: true }))
- `fluencyScore`: `number | null` (@Column({ name: 'fluency_score', type: 'float', nullable: true }))
- `completenessScore`: `number | null` (@Column({ name: 'completeness_score', type: 'float', nullable: true }))
- `prosodyScore`: `number | null` (@Column({ name: 'prosody_score', type: 'float', nullable: true }))
- `finalScore`: `number | null` (@Column({ name: 'final_score', type: 'float', nullable: true }))
- `name`: `'mapped_level',` (@Column({)
- `evaluationResult`: `Record<string, unknown> | null` (@Column({ name: 'evaluation_result', type: 'jsonb', nullable: true }))
- `rawAssessmentResponse`: `Record<string, unknown> | null` (@Column({ name: 'raw_assessment_response', type: 'jsonb', nullable: true }))

## Survey
Source: `src/modules/survey/entities/survey.entity.ts`

Entity: 'surveys'

Fields
- `achievement`: `string[]` (@Column({ type: 'text', array: true }))
- `progress`: `string` (@Column({ type: 'varchar', length: 120 }))
- `challenges`: `string[]` (@Column({ type: 'text', array: true }))
- `hobbies`: `string[]` (@Column({ type: 'text', array: true }))
- `practiceDaily`: `string` (@Column({ name: 'practice_daily', type: 'varchar', length: 50 }))
- `timePractice`: `string` (@Column({ name: 'time_practice', type: 'varchar', length: 50 }))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@OneToOne(() => User, (user) => user.survey, { onDelete: 'CASCADE' }))

## HistoryRoleplayLivekit
Source: `src/modules/role-play-livekit/entities/history-roleplay-livekit.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `onDelete`: `'CASCADE',` (@ManyToOne(() => User, (user) => user.historiesRoleplay, {)
- `userId`: `string` (@Column({ type: 'varchar', nullable: true }))
- `tasks`: `number[]` (@Column({ type: 'int', array: true, nullable: true, default: [] }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => Roleplay, (roleplay) => roleplay.historiesRoleplay, {)
- `cascade`: `true,` (@OneToMany(() => ProgressRoleplayLivekit, (progress) => progress.historyRoleplay, {)
- `roleplayId`: `number` (@Column({ nullable: true }))
- `completionStatus`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## Roleplay
Source: `src/modules/role-play-livekit/entities/roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `name`: `string` (@Column({ nullable: true }))
- `description`: `string` (@Column({ nullable: true, type: 'text' }))
- `levelId`: `Level` (@Column({ nullable: true }))
- `scenarioTag`: `string` (@Column({ nullable: true }))
- `isPremium`: `boolean` (@Column({ default: false }))
- `urlThumb`: `string` (@Column({ nullable: true }))
- `urlLargeThumb`: `string` (@Column({ nullable: true }))
- `lessonBackground`: `string` (@Column({ nullable: true }))
- `backgroundMusic`: `string` (@Column({ nullable: true }))
- `avatar`: `string` (@Column({ nullable: true }))
- `categoryId`: `number` (@Column({ nullable: true }))
- `character`: `CharacterRoleplay` (@OneToOne(() => CharacterRoleplay, { cascade: true, eager: false }))
- `categoryRoleplay`: `CategoryRoleplay` (@ManyToOne(() => CategoryRoleplay))
- `tasks`: `RoleplayTask[]` (@OneToMany(() => RoleplayTask, (task) => task.roleplay))
- `historiesRoleplay`: `HistoryRoleplayLivekit[]` (@OneToMany(() => HistoryRoleplayLivekit, (history) => history.roleplay, { cascade: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## ReportRoleplayLivekit
Source: `src/modules/role-play-livekit/entities/report.roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `userId`: `string` (@Column({ nullable: true, type: 'varchar' }))
- `roleplayId`: `number` (@Column({ nullable: true, type: 'int' }))
- `isLessonDone`: `boolean` (@Column({ nullable: true, type: 'boolean' }))
- `isWholeLesson`: `boolean` (@Column({ nullable: true, type: 'boolean' }))
- `type`: `'enum',` (@Column({)
- `content`: `string` (@Column({ nullable: true, type: 'varchar' }))
- `taskId`: `number` (@Column({ nullable: true, type: 'int' }))
- `taskRoleplay`: `RoleplayTask` (@ManyToOne(() => RoleplayTask))
- `roleplay`: `Roleplay` (@ManyToOne(() => Roleplay))
- `user`: `User` (@ManyToOne(() => User))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## CategoryRoleplay
Source: `src/modules/role-play-livekit/entities/category-roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `name`: `string` (@Column({ nullable: true }))
- `tag`: `string` (@Column({ nullable: true }))
- `roleplays`: `Roleplay` (@OneToMany(() => Roleplay, (roleplay) => roleplay.categoryRoleplay))
- `unknown`: `` (@CreateDateColumn({ type: 'timestamptz' }))
- `unknown`: `` (@UpdateDateColumn({ type: 'timestamptz' }))

## RoleplaySuggestedSentenceGroup
Source: `src/modules/role-play-livekit/entities/roleplay-suggested-sentence.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `heading`: `string` (@Column())
- `groupOrder`: `number` (@Column())
- `task`: `RoleplayTask` (@ManyToOne(() => RoleplayTask, (task) => task.sentenceGroups))
- `sentences`: `RoleplaySuggestedSentence[]` (@OneToMany(() => RoleplaySuggestedSentence, (s) => s.group))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## RoleplaySuggestedSentence
Source: `src/modules/role-play-livekit/entities/sugestion-roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `content`: `string` (@Column({ type: 'text' }))
- `order`: `number` (@Column())
- `group`: `RoleplaySuggestedSentenceGroup` (@ManyToOne(() => RoleplaySuggestedSentenceGroup, (g) => g.sentences))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## ProgressRoleplayLivekit
Source: `src/modules/role-play-livekit/entities/progress-roleplay-livekit.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `historyRoleplay`: `HistoryRoleplayLivekit` (@ManyToOne(() => HistoryRoleplayLivekit, { onDelete: 'CASCADE' }))
- `historyRoleplayId`: `number` (@Column())
- `task`: `number` (@Column({ type: 'int', nullable: true }))
- `isCorrect`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `isImprove`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `improved_sentence`: `string` (@Column({ type: 'text', nullable: true }))
- `explanation`: `string` (@Column({ type: 'text', nullable: true }))
- `userType`: `UserType` (@Column({ type: 'enum', enum: UserType, nullable: true }))
- `text`: `string` (@Column({ type: 'text', nullable: true }))
- `sequence`: `number` (@Column({ type: 'int', nullable: true, default: 0 }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))

## RoleplayTask
Source: `src/modules/role-play-livekit/entities/task-roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `taskOrder`: `number` (@Column())
- `content`: `string` (@Column({ type: 'text' }))
- `roleplayId`: `number` (@Column({ nullable: true }))
- `roleplay`: `Roleplay` (@ManyToOne(() => Roleplay, (roleplay) => roleplay.tasks))
- `sentenceGroups`: `RoleplaySuggestedSentenceGroup[]` (@OneToMany(() => RoleplaySuggestedSentenceGroup, (g) => g.task))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))

## CharacterRoleplay
Source: `src/modules/role-play-livekit/entities/character-roleplay.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `name`: `string` (@Column({ nullable: true }))
- `age`: `string` (@Column({ nullable: true }))
- `voice`: `string` (@Column({ nullable: true }))
- `model`: `string` (@Column({ nullable: true, default: 'gemini-2.5-flash-preview-tts' }))
- `roleplay`: `Roleplay` (@OneToOne(() => Roleplay, { cascade: true, eager: false }))
- `personalities`: `CharacterPersonality[]` (@OneToMany(() => CharacterPersonality, (p) => p.character, { cascade: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## CharacterPersonality
Source: `src/modules/role-play-livekit/entities/character-personality.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `trait`: `string` (@Column())
- `value`: `number` (@Column({ type: 'int', default: 0 }))
- `character`: `CharacterRoleplay` (@ManyToOne(() => CharacterRoleplay, (c) => c.personalities))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## ProgressSpeak
Source: `src/modules/speaks/entities/progress-speak.entity.ts`

Entity: 'progress_speak'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `user`: `User` (@ManyToOne(() => User, { onDelete: 'CASCADE' }))
- `userId`: `string` (@Column({ type: 'varchar', nullable: true }))
- `lessonId`: `number` (@Column({ type: 'int' }))
- `currentWordId`: `number` (@Column({ type: 'int', nullable: true }))
- `learnedWordIds`: `number[]` (@Column({ type: 'int', array: true, nullable: true, default: [] }))
- `latestVoiceWordId`: `number` (@Column({ type: 'int', nullable: true }))
- `voiceFileUrl`: `string` (@Column({ type: 'text', nullable: true }))
- `voiceFilePath`: `string` (@Column({ type: 'text', nullable: true }))
- `completionStatus`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `completionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## SpeakStep
Source: `src/modules/speaks/entities/step.entity.ts`

Entity: 'speak_steps'

Fields
- `id`: `string` (@PrimaryGeneratedColumn('uuid'))
- `speakSession`: `SpeakSession` (@ManyToOne(() => SpeakSession, (speakSession) => speakSession.steps, { onDelete: 'CASCADE' }))
- `sessionId`: `string` (@Column({ type: 'varchar' }))
- `order`: `number` (@Column({ type: 'int', nullable: true }))
- `speakContents`: `SpeakStepContents[]` (@OneToMany(() => SpeakStepContents, (stepContent) => stepContent.step, { cascade: true }))
- `createdAt`: `Date` (@Column({ type: 'date', default: () => 'CURRENT_DATE' }))
- `type`: `'timestamptz',` (@Column({)
- `id`: `number` (@PrimaryGeneratedColumn())
- `language`: `string` (@Column({ type: 'varchar', nullable: false }))
- `content`: `string` (@Column({ type: 'varchar', nullable: false }))
- `type`: `'varchar',` (@Column({)
- `type`: `'text',` (@Column({)
- `step`: `SpeakStep` (@ManyToOne(() => SpeakStep, (step) => step.speakContents, { onDelete: 'CASCADE' }))
- `stepId`: `string` (@Column({ type: 'varchar' }))

## Speak
Source: `src/modules/speaks/entities/speak.entity.ts`

Entity: 'speak'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column({ type: 'varchar' }))
- `description`: `string` (@Column({ type: 'varchar' }))
- `type`: `'int',` (@Column({)
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningLevel, (level) => level.speaks, {)
- `duration`: `string` (@Column({ type: 'varchar' }))
- `thumbnail`: `string` (@Column({ type: 'varchar' }))
- `order`: `number` (@Column({ type: 'int', default: 0 }))
- `sessions`: `SpeakSession[]` (// @OneToMany(() => SpeakExample, (speakExample) => speakExample.speak, { cascade: true }))
- `sessions`: `SpeakSession[]` (@OneToMany(() => SpeakSession, (speakSession) => speakSession.speak, { cascade: true }))
- `createdAt`: `Date` (@Column({ type: 'date', default: () => 'CURRENT_DATE' }))
- `type`: `'timestamptz',` (@Column({)

## SpeakSession
Source: `src/modules/speaks/entities/session.entity.ts`

Entity: 'speak_sessions'

Fields
- `id`: `string` (@PrimaryGeneratedColumn('uuid'))
- `speak`: `Speak` (@ManyToOne(() => Speak, (speak) => speak.sessions, { onDelete: 'CASCADE' }))
- `speakId`: `number` (@Column({ type: 'int', nullable: true }))
- `intros`: `IntroSession[]` (// @Column({ type: 'varchar' }))
- `intros`: `IntroSession[]` (@OneToMany(() => IntroSession, (introSession) => introSession.session, { cascade: true }))
- `name`: `string` (@Column({ type: 'varchar' }))
- `order`: `number` (@Column({ type: 'int', nullable: true }))
- `steps`: `SpeakStep[]` (@OneToMany(() => SpeakStep, (speakStep) => speakStep.speakSession, { cascade: true }))
- `createdAt`: `Date` (@Column({ type: 'date', default: () => 'CURRENT_DATE' }))
- `type`: `'timestamptz',` (@Column({)
- `id`: `string` (@PrimaryGeneratedColumn('uuid'))
- `language`: `string` (@Column({ type: 'varchar' }))
- `intro`: `string` (@Column({ type: 'varchar' }))
- `session`: `SpeakSession` (@ManyToOne(() => SpeakSession, (speakSession) => speakSession.intros, { onDelete: 'CASCADE' }))
- `sessionId`: `string` (@Column({ nullable: true }))
- `voiceIntroUrl`: `string` (@Column({ type: 'varchar' }))
- `createdAt`: `Date` (@Column({ type: 'date', default: () => 'CURRENT_DATE' }))
- `type`: `'timestamptz',` (@Column({)

## UserProgressLearningLessonHistory
Source: `src/modules/history/entities/history-progress-learning-lesson.entity.ts`

Entity: 'user_progress_learning_lesson_history'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `userProgressHistory`: `UserProgressHistory` (@ManyToOne(() => UserProgressHistory, { onDelete: 'CASCADE' }))
- `userProgressHistoryId`: `number` (@Column())
- `blockType`: `number` (@Column({ type: 'int', nullable: true }))
- `step`: `number` (@Column({ type: 'int', nullable: true }))
- `text`: `string` (@Column({ type: 'text', nullable: true }))
- `userType`: `UserType` (@Column({ type: 'enum', enum: UserType, nullable: true }))
- `isCorrect`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `aiFeedback`: `string` (@Column({ type: 'text', nullable: true }))
- `promptToken`: `number` (@Column({ type: 'int', nullable: true }))
- `outputToken`: `number` (@Column({ type: 'int', nullable: true }))
- `attemptNumber`: `number` (@Column({ type: 'int', nullable: true }))
- `isLocked`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `word`: `string` (@Column({ nullable: true }))
- `metadata`: `{` (@Column({ type: 'jsonb', nullable: true }))
- `voiceType`: `string` (@Column({ nullable: true }))
- `translateQuestion`: `string` (@Column({ type: 'text', nullable: true }))
- `hint`: `string` (@Column({ type: 'text', nullable: true }))
- `isReport`: `boolean` (@Column({ default: false }))
- `sequence`: `number` (@Column({ type: 'int', nullable: true, default: 0 }))
- `speed`: `string` (@Column({ nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))

## UserProgressHistory
Source: `src/modules/history/entities/history-progress-learning.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `userLearningLessonProgressHistory`: `UserProgressLearningLessonHistory[]` (@OneToMany()
- `onDelete`: `'CASCADE',` (@ManyToOne(() => User, (user) => user.progressHistories, {)
- `userId`: `string` (@Column({ type: 'varchar', nullable: true }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningLesson, (lesson) => lesson.progressHistories, {)
- `lessonId`: `number` (@Column({ nullable: true }))
- `nativeLanguage`: `string` (@Column({ type: 'varchar', default: 'en' }))
- `language`: `string` (@Column({ type: 'varchar', default: 'en' }))
- `blockTypeCurrent`: `BlockType` (@Column({ type: 'int', nullable: true }))
- `stepCurrent`: `number` (@Column({ type: 'int', nullable: true }))
- `status`: `boolean` (@Column({ type: 'boolean', default: false }))
- `completionStatus`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `completedSteps`: `number` (@Column({ type: 'int', nullable: true }))
- `totalSteps`: `number` (@Column({ type: 'int', nullable: true }))
- `completionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `lesson_result`: `StatusLessonResult` (@Column({ type: 'varchar', nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `unknown`: `` (@UpdateDateColumn({ type: 'timestamptz' }))

## LessonHistorySummary
Source: `src/modules/history/entities/lesson-history.entity.ts`

Entity: 'lesson_history_summary'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `userId`: `string` (@Column({ type: 'varchar', nullable: true }))
- `lessonId`: `number` (@Column({ type: 'int' }))
- `currentPart`: `LessonPartEnum | null` (@Column({ type: 'enum', enum: LessonPartEnum, nullable: true }))
- `completionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `completionStatus`: `boolean | null` (@Column({ type: 'boolean', nullable: true }))
- `learningCompletionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `speakCompletionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `roleplayCompletionPercentage`: `number` (@Column({ type: 'int', default: 0 }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## UserStreak
Source: `src/modules/streak/entities/user-streak.entity.ts`

Entity: 'users_streak'

Fields
- `userId`: `string` (@PrimaryColumn({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@ManyToOne(() => User, { onDelete: 'CASCADE' }))
- `streakDays`: `number` (@Column({ name: 'streak_days', type: 'int', default: 0 }))
- `longestStreak`: `number` (@Column({ name: 'longest_streak', type: 'int', default: 0 }))
- `lastSessionDate`: `string | null` (@Column({ name: 'last_session_date', type: 'varchar', nullable: true }))
- `streakFreezeRemaining`: `number` (@Column({ name: 'streak_freeze_remaining', type: 'int', default: 0 }))
- `coinBalance`: `number` (@Column({ name: 'coin_balance', type: 'numeric', precision: 12, scale: 2, default: 0 }))

## Character
Source: `src/modules/character/entities/character.entity.ts`

Entity: 'characters'

Fields
- `name`: `string` (@Column({ type: 'varchar', length: 120 }))
- `personality`: `string[]` (@Column({ type: 'text', array: true }))
- `speed`: `CharacterSpeed` (@Column({ type: 'enum', enum: CharacterSpeed, enumName: 'character_speed_enum' }))
- `avatar`: `string` (@Column({ type: 'varchar', length: 500 }))
- `countryCode`: `string` (@Column({ name: 'country_code', type: 'varchar', length: 10 }))
- `status`: `CharacterStatus` (@Column({ type: 'enum', enum: CharacterStatus, enumName: 'character_status_enum' }))
- `price`: `string` (@Column({ type: 'numeric', precision: 12, scale: 2 }))
- `greetingMessage`: `string` (@Column({ name: 'greeting_message', type: 'text' }))
- `voiceGreeting`: `string` (@Column({ name: 'voice_greeting', type: 'text' }))
- `videoUrl`: `string` (@Column({ name: 'video_url', type: 'varchar', length: 500 }))
- `voiceIntro`: `string` (@Column({ name: 'voice_intro', type: 'text' }))
- `introMessage`: `string` (@Column({ name: 'intro_message', type: 'text' }))
- `name`: `'response_language',` (@Column({)
- `name`: `'response_mode',` (@Column({)
- `name`: `'feedback_style',` (@Column({)
- `name`: `'response_length',` (@Column({)
- `ownerships`: `UserCharacterOwnership[]` (@OneToMany(() => UserCharacterOwnership, (ownership) => ownership.character))

## UserCharacterOwnership
Source: `src/modules/character/entities/user-character-ownership.entity.ts`

Entity: 'user_character_ownerships'

Fields
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `characterId`: `string` (@Column({ name: 'character_id', type: 'uuid' }))
- `name`: `'response_length',` (@Column({)
- `name`: `'feedback_style',` (@Column({)
- `user`: `User` (@ManyToOne(() => User, (user) => user.ownedCharacters, { onDelete: 'CASCADE' }))
- `character`: `Character` (@ManyToOne(() => Character, (character) => character.ownerships, { onDelete: 'CASCADE' }))

## Profile
Source: `src/modules/profile/entities/profile.entity.ts`

Entity: 'profiles'

Fields
- `nativeLanguage`: `string` (@Column({ name: 'native_language', type: 'varchar', length: 50 }))
- `age`: `string` (@Column({ type: 'varchar', length: 20 }))
- `gender`: `Gender` (@Column({ type: 'enum', enum: Gender, enumName: 'gender_enum' }))
- `name`: `string` (@Column({ type: 'varchar', length: 120 }))
- `level`: `Level` (@Column({ type: 'enum', enum: Level, enumName: 'level_enum' }))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@OneToOne(() => User, (user) => user.profile, { onDelete: 'CASCADE' }))

## Device
Source: `src/modules/device/entities/device.entity.ts`

Entity: 'devices'

Fields
- `deviceId`: `string` (@Column({ name: 'device_id', type: 'varchar', nullable: true }))
- `name`: `'device_category',` (@Column({)
- `provider`: `Provider` (@Column({ type: 'enum', enum: Provider, enumName: 'device_provider_enum' }))
- `userId`: `string | null` (@Column({ name: 'user_id', type: 'varchar', nullable: true }))
- `user`: `User | null` (@ManyToOne(() => User, (user) => user.devices, { onDelete: 'SET NULL' }))
- `sessions`: `Session[]` (@OneToMany(() => Session, (session) => session.device))

## Clap
Source: `src/modules/clap/entities/clap.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `date`: `Date` (@Column({ type: 'date', nullable: true }))
- `country`: `string` (@Column({ type: 'varchar', nullable: true }))
- `screen`: `string` (@Column({ type: 'varchar', nullable: true }))
- `time`: `string` (@Column({ type: 'varchar', nullable: true }))
- `unknown`: `` (@CreateDateColumn({ type: 'timestamptz' }))
- `unknown`: `` (@UpdateDateColumn({ type: 'timestamptz' }))

## Learning
Source: `src/modules/learning/entities/learning.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `name`: `string` (@Column({ type: 'varchar', nullable: true }))
- `unknown`: `` (@CreateDateColumn({ type: 'timestamptz' }))
- `unknown`: `` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningWord
Source: `src/modules/learning/entities/word.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `text`: `string` (@Column({ type: 'varchar', nullable: true }))
- `ipa`: `string` (@Column({ type: 'varchar', nullable: true }) // <-- Đổi ở đây)
- `meaning`: `string` (@Column({ type: 'varchar', nullable: true }))
- `pronunciationAudioUrl`: `string` (@Column({ type: 'varchar', nullable: true }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningContent, (content) => content.words, {)
- `createdAt`: `Date` (@Column({ nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningLevel
Source: `src/modules/learning/entities/level.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `name`: `string` (@Column({ type: 'enum', enum: Level, enumName: 'level_enum' }))
- `description`: `string` (@Column({ type: 'text', nullable: true }))
- `units`: `LearningUnit[]` (@OneToMany(() => LearningUnit, (unit) => unit.level, { cascade: true }))
- `speaks`: `Speak[]` (@OneToMany(() => Speak, (speak) => speak.levelSpeak, { cascade: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningGrammarPoint
Source: `src/modules/learning/entities/grammar-point.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `grammarPoint`: `string` (@Column({ type: 'varchar' }))
- `example`: `string` (@Column({ type: 'varchar', nullable: true }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningContent, (content) => content.grammarPoints, {)
- `createdAt`: `Date` (@Column({ nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningContent
Source: `src/modules/learning/entities/content.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column({ type: 'varchar' }))
- `description`: `string` (@Column({ type: 'text' }))
- `prompt`: `string` (@Column({ type: 'varchar', nullable: true }))
- `exerciseWordsCount`: `number` (@Column({ type: 'int' }))
- `exerciseGrammarCount`: `number` (@Column({ type: 'int' }))
- `lectureAvailable`: `boolean` (@Column({ type: 'boolean' }))
- `practiceAvailable`: `boolean` (@Column({ type: 'boolean' }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningLesson, (lesson) => lesson.contents, {)
- `lessonId`: `number` (@Column({ nullable: true }))
- `words`: `LearningWord[]` (@OneToMany(() => LearningWord, (word) => word.content, { cascade: true }))
- `cascade`: `true,` (@OneToMany(() => LearningGrammarPoint, (grammar) => grammar.content, {)
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningLesson
Source: `src/modules/learning/entities/lesson.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column({ type: 'varchar' }))
- `level`: `number` (@Column({ type: 'int', nullable: true }))
- `type`: `string` (@Column({ type: 'varchar' }))
- `order`: `number` (@Column({ type: 'int' }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningUnit, (unit) => unit.lessons, {)
- `unitId`: `number` (@Column({ nullable: true }))
- `isActive`: `boolean` (@Column({ type: 'bool', nullable: true }))
- `blocks`: `Block[]` (@OneToMany(() => Block, (block) => block.lesson, { cascade: true }))
- `cascade`: `true,` (@OneToMany(() => LearningContent, (content) => content.lesson, {)
- `lesson_benchmark_time`: `number` (// @OneToMany(() => LearningLessonQuestion, (question) => question.lesson))
- `lesson_benchmark_time`: `number` (@Column({ type: 'int', nullable: true }))
- `nullable`: `true,` (@OneToMany(() => UserProgressHistory, (history) => history.lesson, {)
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## LearningUnit
Source: `src/modules/learning/entities/unit.entity.ts`

Entity: default

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column({ type: 'varchar' }))
- `description`: `string` (@Column({ type: 'text' }))
- `totalLessons`: `number` (@Column({ type: 'int' }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningLevel, (level) => level.units, {)
- `levelId`: `number` (@Column({ nullable: true }))
- `nullable`: `true,` (@OneToMany(() => LearningLesson, (lesson) => lesson.unit, {)
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

## RankHistory
Source: `src/modules/rank/entities/rank-history.entity.ts`

Entity: 'rank_history'

Fields
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar', primary: true }))
- `rankPosition`: `number` (@Column({ name: 'rank_position', type: 'int' }))
- `totalUsers`: `number` (@Column({ name: 'total_users', type: 'int' }))
- `name`: `'cefr_level',` (@Column({)
- `score`: `number | null` (@Column({ name: 'score', type: 'float', nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ name: 'created_at', type: 'timestamptz' }))

## Report
Source: `src/modules/report/entities/report.entity.ts`

Entity: 'reports'

Fields
- `rate`: `number | null` (@Column({ type: 'int', nullable: true }))
- `type`: `ReportType | null` (@Column({ type: 'enum', enum: ReportType, enumName: 'report_type_enum', nullable: true }))
- `content`: `string | null` (@Column({ type: 'text', nullable: true }))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@ManyToOne(() => User, (user) => user.reports, { onDelete: 'CASCADE' }))

## Block
Source: `src/modules/step/entities/block.entity.ts`

Entity: 'blocks'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column())
- `type`: `'enum',` (@Column({)
- `order`: `number` (@Column({ default: 1 }))
- `contextConversation`: `string` (@Column({ type: 'varchar', nullable: true }))
- `studentRole`: `string` (@Column({ type: 'varchar', nullable: true }))
- `teacherRole`: `string` (@Column({ type: 'varchar', nullable: true }))
- `lessonId`: `number` (@Column({ nullable: true }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => LearningLesson, (lesson) => lesson.blocks, {)
- `steps`: `Step[]` (@OneToMany(() => Step, (step) => step.block, { cascade: true }))

## Step
Source: `src/modules/step/entities/step.entity.ts`

Entity: 'steps'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `title`: `string` (@Column())
- `type`: `'enum',` (@Column({)
- `order`: `number` (@Column({ default: 1 }))
- `language`: `string` (@Column({ type: 'varchar', default: 'en' }))
- `word_or_structure`: `string` (@Column())
- `maxAttempts`: `number` (@Column({ default: 3 }))
- `userAction`: `boolean` (@Column({ type: 'boolean', nullable: true }))
- `audio_name`: `string` (@Column({ type: 'varchar', nullable: true }))
- `audio_link`: `string` (@Column({ type: 'varchar', nullable: true }))
- `blockId`: `number` (@Column({ nullable: true }))
- `onDelete`: `'CASCADE',` (@ManyToOne(() => Block, (block) => block.steps, {)
- `contents`: `StepContent[]` (@OneToMany(() => StepContent, (content) => content.step, { cascade: true }))
- `id`: `number` (@PrimaryGeneratedColumn())
- `language`: `string` (@Column())
- `content`: `string` (@Column('text'))
- `type`: `'varchar',` (@Column({)
- `step`: `Step` (@ManyToOne(() => Step, (step) => step.contents, { onDelete: 'CASCADE' }))
- `stepId`: `number` (@Column())

## CoinTransaction
Source: `src/modules/coin/entities/coin-transaction.entity.ts`

Entity: 'coin_transactions'

Fields
- `id`: `string` (@PrimaryGeneratedColumn('uuid'))
- `userId`: `string` (@Column({ name: 'user_id', type: 'varchar' }))
- `user`: `User` (@ManyToOne(() => User, { onDelete: 'CASCADE' }))
- `amount`: `number` (@Column({ type: 'int' }))
- `type`: `CoinTransactionType` (@Column({ type: 'enum', enum: CoinTransactionType, enumName: 'coin_tx_type_enum' }))
- `source`: `CoinTransactionSource` (@Column({ type: 'enum', enum: CoinTransactionSource, enumName: 'coin_tx_source_enum' }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))

## LessonBundle
Source: `src/modules/lessons/entities/lesson-bundle.entity.ts`

Entity: 'lesson_bundle'

Fields
- `id`: `number` (@PrimaryGeneratedColumn())
- `unitId`: `number` (@Column({ nullable: true }))
- `learningLessonId`: `number` (@Column({ nullable: true }))
- `roleplayId`: `number` (@Column({ nullable: true }))
- `speakId`: `number` (@Column({ nullable: true }))
- `unit`: `LearningUnit` (@ManyToOne(() => LearningUnit, { onDelete: 'CASCADE', nullable: true }))
- `learningLesson`: `LearningLesson` (@OneToOne(() => LearningLesson, { onDelete: 'CASCADE', nullable: true }))
- `roleplay`: `Roleplay` (@OneToOne(() => Roleplay, { onDelete: 'SET NULL', nullable: true }))
- `speak`: `Speak` (@OneToOne(() => Speak, { onDelete: 'SET NULL', nullable: true }))
- `createdAt`: `Date` (@CreateDateColumn({ type: 'timestamptz' }))
- `updatedAt`: `Date` (@UpdateDateColumn({ type: 'timestamptz' }))

