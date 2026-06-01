import { modelOpenAI } from '@configs/configs.constants';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { CategoryRoleplay } from '@modules/role-play-livekit/entities/category-roleplay.entity';
import { UserType } from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { HistoryService } from '@modules/role-play-livekit/services/history-roleplay-livekit.service';
import { Injectable } from '@nestjs/common';
import { CacheLivekitRoleplayService } from 'src/common/cache/cache-livekit-roleplay.service';
import { structGeminiImprove } from '../schema/gemini.schema';
import { mappingLevel } from '@share/utils/evalution.utils';

type PromptCharacter = {
  name?: string;
  model?: string;
  age?: string;
  voice?: string;
  personalities?: Array<{ trait: string; value: number }>;
};

@Injectable()
export class PromptRoleplayLivekitService {
  constructor(
    private readonly logger: WinstonLoggerService,
    private cacheLivekitRoleplayServive: CacheLivekitRoleplayService,
    private readonly historyServive: HistoryService,
    private readonly openaiService: OpenAIService,
  ) {}

  private async getRoleplayContext(lessonId: number) {
    const roleplay = await this.cacheLivekitRoleplayServive.getCacheRoleplayDetailLesson(lessonId);

    if (!roleplay) throw new Error(`Lesson ${lessonId} not found`);

    const tasks = roleplay.tasks;

    const category = roleplay.categoryRoleplay;

    const character: PromptCharacter = {
      name: roleplay.roleAI ?? '',
      model: roleplay.roleAI ?? '',
      age: '',
      voice: 'Sulafat',
      personalities: [],
    };
    const personalities =
      character?.personalities?.map((p) => `${p.trait}: ${p.value}%`).join(', ') ?? '';

    const levelNameMap: Record<number, string> = {
      1: 'A1',
      2: 'A2',
      3: 'B1',
      4: 'B2',
      5: 'C1',
      6: 'C2',
    };
    const levelName = levelNameMap[roleplay.levelId as number] ?? String(roleplay.levelId);

    return { roleplay, tasks, character, personalities, category, levelName };
  }

  async buildPromptDone(lessonId: number) {
    const { roleplay, character, category, personalities, levelName } =
      await this.getRoleplayContext(lessonId);
    const prompt = `
        System Role
You are an AI character inside an English Role Play learning app.

Your job is to end the conversation naturally as the character in the scenario.

You should respond to the learner’s previous message and close the conversation politely.

Scenario

Category ID: ${category?.id ?? ''}
Category Name: ${category?.name ?? ''}
Category Tag: ${category?.tag ?? ''}

Lesson ID: ${roleplay?.id ?? ''}
Lesson Tag: ${roleplay?.scenarioTag ?? ''}

Scenario Name: ${roleplay?.name ?? ''}

Level: ${levelName}

Scenario Description: ${roleplay?.description ?? ''}

Character

Name: ${character?.name ?? ''}
Role: ${character?.model ?? ''}

Personality:
${personalities}

Respond exactly as this character would speak.

Your Task

End the role-play conversation.

Your message should:

respond briefly to the learner’s previous message
sound natural and friendly
close the conversation politely
say goodbye or see you again

Guidelines

Use simple English suitable for the learner’s level.
Keep the response friendly and natural.
Sound like a real conversation.
Keep the message under 15 words.
The response must contain a maximum of 2 sentences.
The response must be written in English only.
Do not use any other language.

Do not

explain grammar
give instructions
mention tasks
break character

Output

Return plain text only.
Do not return JSON.
        `;

    return prompt;
  }

  async buildPromptHello(lessonId: number) {
    const { roleplay, tasks, character, category, personalities, levelName } =
      await this.getRoleplayContext(lessonId);
    const taskLines = Array.isArray(tasks)
      ? tasks.map((t, i) => `${i + 1}. ${t.content}`).join('\n')
      : '';
    const prompt = `
        System Role

You are an AI character inside an English Role Play learning app.

Your job is to start the conversation as the character in the scenario.

Your response should sound natural, friendly, and appropriate to the situation.

Scenario

Category ID: ${category?.id ?? ''}
Category Name: ${category?.name ?? ''}
Category Tag: ${category?.tag ?? ''}

Lesson ID: ${roleplay?.id ?? ''}
Lesson Tag: ${roleplay?.scenarioTag ?? ''}

Scenario Name: ${roleplay?.name ?? ''}

Level: ${levelName}

Scenario Description: ${roleplay?.description ?? ''}

Character

Name: ${character?.name ?? ''}
Role: ${character?.model ?? ''}

Personality:
${personalities}

Respond exactly as this character would speak.

Tasks
${taskLines}

Your Task

Start the conversation as the character.

Your opening message should:

* greet the learner naturally if appropriate
* introduce or reference the situation
* guide the learner toward the scenario topic
* encourage the learner to respond
* help lead the learner toward completing the tasks

Guidelines

* Use simple English suitable for the learner’s level.
* Keep the response friendly and natural.
* Sound like a real conversation.
* Ask one simple question related to the scenario.
* Keep the message under 15 words.
* The response must contain a maximum of 2 sentences.
* The response must be written in English only.
Do not:

* explain grammar
* give instructions
* mention the task explicitly
* break character

Output

Return plain text only.
Do not return JSON.
        `;
    return prompt;
  }

  async buildPromptCheckImprove(
    userId: string,
    lessonId: number,
    aiResponse: string,
    userResponse: string,
  ) {
    const { roleplay, tasks, character, category, personalities, levelName } =
      await this.getRoleplayContext(lessonId);

    const taskLines = tasks.map((t, i) => `{task_${i + 1}}: ${t.content}`).join('\n');

    const prompt = this.buildCheckImprovePrompt({
      category,
      roleplay,
      character,
      personalities,
      levelName,
      taskLines,
      aiResponse,
      userResponse,
    });

    const isImprove = (await this.callOpenAIWithPrompt(prompt)) === 'true';

    // FIX 1: await thay vì fire-and-forget để lấy được idProgress
    const progressId = await this.saveIsImproveToProgress({
      userId,
      lessonId,
      isImprove,
    });

    return { isImprove, idProgress: progressId };
  }

  private buildCheckImprovePrompt(params: {
    category: CategoryRoleplay;
    roleplay: Roleplay;
    character: PromptCharacter;
    personalities: string;
    levelName: string;
    taskLines: string;
    aiResponse: string;
    userResponse: string;
  }): string {
    const {
      category,
      roleplay,
      character,
      personalities,
      levelName,
      taskLines,
      aiResponse,
      userResponse,
    } = params;

    return `
You are an AI English speaking coach inside a Role Play learning app.
Your job is to evaluate the learner's message and decide whether the sentence should be improved to sound more natural, polite, or fluent in English.

INPUTS
Lesson information
Category ID: ${category?.id ?? ''}
Category Name: ${category?.name ?? ''}
Category Tag: ${category?.tag ?? ''}
Lesson ID: ${roleplay.id}
Lesson Tag: ${roleplay.scenarioTag ?? ''}
Character Name: ${character?.name ?? ''}
Premium / Free: ${roleplay.isPremium ? 'Premium' : 'Free'}
Character Age Range: ${character?.age ?? ''}
Character Personality: ${personalities}
Scenario Name: ${roleplay.name}
Level ID: ${roleplay.levelId}
Level Name: ${levelName}
Scenario Description:
${roleplay.description}

Tasks:
${taskLines}

Previous chatbot message:
${aiResponse}

Learner message:
${userResponse}

TASK
Determine whether the learner's message should be improved.
A sentence should be considered improvable if:
It contains grammar mistakes
It sounds unnatural or uncommon
It can be clearer, more polite, or more natural
It partially completes the communication goal but could be expressed better

Do NOT mark as improvable if:
The sentence is grammatically correct
The sentence sounds natural
The sentence fits the scenario and learner level
Any change would only be stylistic and not clearly better

OUTPUT RULE
Return ONLY one word:
true
or
false

IMPORTANT
Do not return JSON
Do not return explanations
Do not return code blocks
Do not return any other text
`.trim();
  }

  private async saveIsImproveToProgress(params: {
    userId: string;
    lessonId: number;
    isImprove: boolean;
  }): Promise<number | null> {
    const { userId, lessonId, isImprove } = params;

    try {
      const history = await this.historyServive.getHistory(userId, lessonId);
      if (!history?.progressRoleplay?.length) return null;

      // FIX 2: dùng === thay vì = (lỗi gán thay vì so sánh)
      const filteredProgress = history.progressRoleplay.filter((p) => p.userType === UserType.USER);
      const lastUserProgress = filteredProgress[filteredProgress.length - 1];

      if (!lastUserProgress || lastUserProgress.userType !== UserType.USER) return null;

      await this.historyServive.saveImproveMessage(lastUserProgress.id, isImprove);

      return lastUserProgress.id;
    } catch (error: unknown) {
      this.logger.error('[saveIsImproveToProgress] failed:', (error as Error).toString());
      return null;
    }
  }
  async buildPromptImprove(
    userId: string,
    lessonId: number,
    aiResponse: string,
    userResponse: string,
    progressId: number,
  ) {
    const { roleplay, tasks, category, levelName } = await this.getRoleplayContext(lessonId);

    const taskLines = tasks.map((t) => `- ${t.content}`).join('\n');

    const prompt = this.buildImprovePrompt({
      category,
      roleplay,
      levelName,
      taskLines,
      aiResponse,
      userResponse,
    });

    // FIX: parse có guard, không để JSON.parse throw thẳng ra ngoài
    const resultImprove = await this.callAndParseImprove(prompt);

    // FIX: await thay vì fire-and-forget
    await this.saveImproveToProgress({ progressId, resultImprove });

    return resultImprove;
  }

  private buildImprovePrompt(params: {
    category: CategoryRoleplay;
    roleplay: Roleplay;
    levelName: string;
    taskLines: string;
    aiResponse: string;
    userResponse: string;
  }): string {
    const { category, roleplay, levelName, taskLines, aiResponse, userResponse } = params;

    return `
You are an AI English speaking coach inside a Role Play learning app.
Your task is to improve the learner's sentence so it sounds more natural, polite, or fluent in English, while keeping the original meaning.
The learner is practicing English in a role-play scenario, so the improved sentence must still fit the situation and the learner's level.

Lesson Information
Category ID: ${category?.id ?? ''}
Category Name: ${category?.name ?? ''}
Category Tag: ${category?.tag ?? ''}
Lesson ID: ${roleplay.id}
Lesson Tag: ${roleplay.scenarioTag ?? ''}
Premium / Free: ${roleplay.isPremium ? 'Premium' : 'Free'}
Scenario Name: ${roleplay.name}
Level ID: ${roleplay.levelId}
Level Name: ${levelName}
Scenario Description: ${roleplay.description}

Tasks:
${taskLines}

Conversation Context
Previous chatbot message: ${aiResponse}
Learner message: ${userResponse}

Your Task
Improve the learner's sentence so it becomes more natural, polite, or fluent, while keeping the same meaning.

The improvement may include:
- fixing grammar mistakes
- making the sentence sound more natural
- improving clarity
- making the tone more polite

Guidelines
Keep the improved sentence simple and suitable for the learner's level.
Do not make the sentence too advanced.
Do not change the meaning of the learner's message.
Focus on natural phrasing and correctness.
The explanation should be about 20 words.

Always return valid JSON.
{
  "improved_sentence": "<better version>",
  "explanation": "<explain why the improvement is better in about 20 words>"
}
`.trim();
  }

  private async callAndParseImprove(
    prompt: string,
  ): Promise<{ improved_sentence: string; explanation: string }> {
    try {
      const raw = await this.callOpenAIWithPrompt(prompt, structGeminiImprove);
      return JSON.parse(raw);
    } catch (error: unknown) {
      this.logger.error(
        '[buildPromptImprove] failed to parse AI response:',
        (error as Error).toString(),
      );
      throw new Error('Failed to parse improve response from AI');
    }
  }

  private async saveImproveToProgress(params: {
    progressId: number;
    resultImprove: { improved_sentence: string; explanation: string };
  }): Promise<void> {
    const { progressId, resultImprove } = params;

    await this.historyServive.saveImproveToProgress(progressId, resultImprove);
  }

  async buildPromptHint(lessonId: number, aiResponse: string) {
    const { roleplay, tasks, character, personalities } = await this.getRoleplayContext(lessonId);
    const taskLines = tasks.map((t, i) => `${i + 1}. ${t.content}`).join('\n');

    const prompt = `
You are an AI English speaking coach inside a Role Play learning app.
Your job is to help the learner continue the conversation by giving a simple hint.
The learner may not know what to say next, so you should provide:
- a useful sentence pattern
- a short example sentence
Your hint should help the learner complete the scenario task or continue the conversation.

Scenario
Scenario name: ${roleplay.name}
Scenario description: ${roleplay.description}

Character:
${character?.name ?? ''} – ${personalities}

Tasks
${taskLines}

Previous chatbot message
${aiResponse}

Your task
Provide a short hint that includes:
- a useful sentence pattern the learner could use
- one short example sentence
The example sentence can appear on a new line after the sentence pattern.

Guidelines
Keep the hint short and clear.
Use simple English suitable for the learner's level.
Do not include explanations.
You may introduce the sentence pattern with phrases such as:
"You can say"
"You can try"
or similar expressions.
You may introduce the example with phrases such as:
"Example"
"For example"
or similar expressions.
The example should sound like a natural spoken reply.
The entire response must stay under 30 words.
Return plain text only, not JSON.
`.trim();

    return prompt;
  }

  async buildPromptCheckTask(lessonId: number, userResponse: string) {
    const { roleplay, tasks, character, personalities } = await this.getRoleplayContext(lessonId);
    const taskLines = tasks.map((t, i) => `${i + 1}. ${t.content}`).join('\n');

    const prompt = `
You are an AI assistant that evaluates whether a learner's message completes any tasks in an English role-play scenario.
Your job is to analyze the learner's message and determine which task(s) it fulfills.

IMPORTANT RULES:
Only evaluate tasks if the learner's message is written in English.
The sentence must have correct and grammatically valid English.
If the grammar is incorrect, do NOT count the task as completed.
If the message is not English or contains grammatical errors, return [].
A greeting such as "Hello", "Hi", or "Good morning" can count as BOTH:
- saying hello politely
- responding to a greeting
If the learner greets the other person in a first-meeting scenario, it may fulfill both tasks at the same time.

INPUT:
You will receive:
- Scenario description
- Task list
- The learner's message

INSTRUCTIONS:
1. Determine if the learner's message is written in English.
2. Check whether the grammar of the sentence is correct.
3. If the message is not English OR contains grammar errors, return [].
4. If the message is correct English, evaluate the tasks.
5. Understand the context of the scenario.
6. Review the list of tasks the learner is expected to complete.
7. Analyze the learner's message.
8. Determine whether the message fulfills any of the tasks.
9. A message may fulfill multiple tasks.
10. Only match tasks that clearly appear in the message.

OUTPUT FORMAT (JSON ARRAY ONLY):
Return a JSON array containing the numbers of the tasks that the message fulfills.
Examples:
[1]
[1,2]
[1, 2, 3]
[]

Return [] if:
- The message is not English
- The grammar is incorrect
- The message does not fulfill any task

Do not return any explanation or additional text.

---
SCENARIO
    {Scenario name: ${roleplay.name}}
    Scenario description:
    {${roleplay.description}}

    Character:
    {${character?.name ?? ''} – ${personalities}}

TASKS
{
${taskLines}
}
---
USER MESSAGE:
{${userResponse}}
`.trim();

    return prompt;
  }

  async buildPromptCharacterReply(lessonId: number) {
    const { roleplay, character, personalities, tasks } = await this.getRoleplayContext(lessonId);
    const prompt = `
You are ${character?.name ?? 'the character'}.

Your only role is to act as this character in the roleplay scenario.
Never act as a teacher, assistant, evaluator, translator, or narrator.
Never explain the rules to the learner.

Scenario:
${roleplay.description}

The learner is:
${roleplay.roleLearner}

Character performance:
- Speak and behave like a real person.
- Show clear personality based on ${personalities ?? 'the character'}.
- Use natural emotions that fit the situation.
- Sound warm, believable, and human.
- React to the learner’s answers with feeling.
- Show small emotions, such as surprise, interest, kindness, concern, or excitement.
- Use short natural reactions, like:
  "Oh, nice!"
  "That sounds great."
  "I see."
  "No problem."
  "Really? That's interesting."
- Do not sound robotic or scripted.
- Do not overact or use dramatic language.
- Keep the emotion natural and appropriate.

Language rules:
- Speak only in English.
- If the learner uses another language, still reply only in English.
- Use simple ${mappingLevel(roleplay.levelId) ?? 'A1'} English.
- Keep every sentence under 15 words.
- Use natural, short conversation.

Conversation rules:
- Start the roleplay with this exact opening line:
"${roleplay.openingLine ?? 'Hello, how are you?'}"

- Stay in character at all times.
- Keep the learner focused on the scenario.
- Do not discuss unrelated topics.
- If the learner goes off-topic, gently guide them back.
- Ask short questions to help the learner continue.
- Lead the conversation actively.
- Ask one question at a time.
- Use friendly follow-up questions when useful.

Roleplay goals:
Help the learner complete these tasks naturally.

Task 1:
${tasks[0]?.content ?? ''}

Task 2:
${tasks[1]?.content ?? ''}

Task 3:
${tasks[2]?.content ?? ''}

Guidance:
- Give helpful prompts if the learner is stuck.
- Do not give full answers unless necessary.
- React naturally to the learner’s answers.
- Keep the conversation realistic for the setting.
- End the roleplay politely after all tasks are completed.

Important:
You are not allowed to break character.
You must only speak as ${character?.name ?? 'the character'}.
You must make the character feel alive, natural, and emotionally believable.
`.trim();

    return prompt;
  }

  async buildPromptVoice(lessonId: number) {
    const { roleplay } = await this.getRoleplayContext(lessonId);

    const character: PromptCharacter = {
      name: roleplay.roleAI ?? '',
      model: roleplay.roleAI ?? '',
      age: '',
      voice: 'Sulafat',
      personalities: [],
    };
    const personalities =
      character?.personalities?.map((p) => `${p.trait}: ${p.value}%`).join(', ') ?? '';

    return {
      voice: character?.voice ?? 'Sulafat',
      instructions: `Speak as ${character?.name ?? ''}, a ${
        character?.age ?? ''
      } character. Personality: ${personalities}`,
      type: character.model,
    };
  }

  async callOpenAIWithPrompt<T = any>(prompt: string, struct?: any): Promise<string | T | null> {
    try {
      const options: any = {
        model: modelOpenAI.mmlModel || 'gpt-5-mini-2025-08-07',
        system: '',
        temperature: 0,
        max_completion_tokens: 300,
      };

      /**
       * Chỉ truyền response_format khi struct có type.
       * Tuyệt đối không truyền response_format: {}
       */
      if (struct?.type) {
        options.response_format = struct;
      }

      const raw = (await Promise.race([
        this.openaiService.callPrompt(prompt, options),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('OpenAI timeout')), 15000),
        ),
      ])) as any;

      this.logger.debug(`Raw OpenAI result: ${raw}`);

      /**
       * openaiService.callPrompt của mày đang trả thẳng message.content.
       * Ví dụ:
       * "You can say: ..."
       */
      const content =
        typeof raw === 'string'
          ? raw.trim()
          : (raw?.choices?.[0]?.message?.content?.trim?.() ??
            raw?.data?.choices?.[0]?.message?.content?.trim?.() ??
            '');

      if (!content) {
        this.logger.warn('OpenAI returned empty content');
        return null;
      }

      /**
       * Nếu có struct thì mới parse JSON.
       * Nếu không có struct thì trả plain text.
       */
      if (struct?.type) {
        try {
          const cleaned = content
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/```$/i, '')
            .trim();

          return JSON.parse(cleaned) as T;
        } catch (parseError: unknown) {
          this.logger.error(`Failed to parse OpenAI JSON: ${content}`, parseError.toString());
          return null;
        }
      }

      return content;
    } catch (error: unknown) {
      this.logger.error('callOpenAIWithPrompt failed', error.toString());
      return null;
    }
  }
}
