export const DataRoleplay = [
  {
    name: 'Greetings',
    tag: 'New',
    roleplays: [
      {
        name: 'Introducing yourself',
        description:
          'You meet someone for the first time and want to say hello and introduce yourself.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say hello politely',
            sentenceGroups: [
              {
                heading: 'Hello',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hello',
                    order: 1,
                  },
                  {
                    content: 'Hi',
                    order: 2,
                  },
                  {
                    content: 'Good morning',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say your name',
            sentenceGroups: [
              {
                heading: 'My name is...',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My name is ___',
                    order: 1,
                  },
                  {
                    content: 'I am ___',
                    order: 2,
                  },
                  {
                    content: "I'm ___",
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond to a greeting',
            sentenceGroups: [
              {
                heading: 'Nice to meet you',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Nice to meet you',
                    order: 1,
                  },
                  {
                    content: 'Nice meeting you',
                    order: 2,
                  },
                  {
                    content: 'Nice to meet you too',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Anna',
          age: '18-30',
          role: 'Introducing yourself',
          personalities: [
            {
              trait: 'Friendly',
              value: 90,
            },
            {
              trait: 'Polite',
              value: 85,
            },
            {
              trait: 'Patient',
              value: 52,
            },
          ],
        },
      },
      {
        name: 'Asking where someone is from',
        description:
          'You are having a short conversation with someone new in a casual place. After getting their attention, you want to know where they come from and share your own information.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention naturally',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me',
                    order: 1,
                  },
                  {
                    content: 'Can I ask you something?',
                    order: 2,
                  },
                  {
                    content: 'Sorry, one question',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about the other person’s country',
            sentenceGroups: [
              {
                heading: 'Asking about origin',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Where are you from?',
                    order: 1,
                  },
                  {
                    content: 'Which country are you from?',
                    order: 2,
                  },
                  {
                    content: 'Are you from ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say your own country',
            sentenceGroups: [
              {
                heading: 'Saying your origin',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m from ___',
                    order: 1,
                  },
                  {
                    content: 'I come from ___',
                    order: 2,
                  },
                  {
                    content: 'I’m originally from ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Jack',
          age: '18-30',
          role: 'Asking where someone is from',
          personalities: [
            {
              trait: 'Friendly',
              value: 86,
            },
            {
              trait: 'Curious',
              value: 83,
            },
            {
              trait: 'Polite',
              value: 92,
            },
          ],
        },
      },
      {
        name: 'Meeting a new classmate',
        description:
          'You are sitting in a classroom before the lesson starts. You want to make small talk with Ms. Emma by talking about the class and today’s lesson.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Comment on the situation',
            sentenceGroups: [
              {
                heading: 'Commenting on the situation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It’s quite crowded today',
                    order: 1,
                  },
                  {
                    content: 'This classroom is bigger than I expected',
                    order: 2,
                  },
                  {
                    content: 'Looks like a full class today',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Talk about today’s class',
            sentenceGroups: [
              {
                heading: 'Talking about the class',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'This class starts at ___, right?',
                    order: 1,
                  },
                  {
                    content: 'I think the lesson is about ___',
                    order: 2,
                  },
                  {
                    content: 'Today’s topic seems interesting',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask about the lesson',
            sentenceGroups: [
              {
                heading: 'Asking about the lesson',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Do you know what today’s lesson is about?',
                    order: 1,
                  },
                  {
                    content: 'Have you taken this class before?',
                    order: 2,
                  },
                  {
                    content: 'Is this topic difficult?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Emma',
          age: '20-35',
          role: 'Meeting a new classmate',
          personalities: [
            {
              trait: 'Open-minded',
              value: 87,
            },
            {
              trait: 'Friendly',
              value: 70,
            },
            {
              trait: 'Calm',
              value: 91,
            },
          ],
        },
      },
      {
        name: 'Asking for information',
        description:
          'You approach Ms. Clara at a public place such as a reception desk or service counter to ask for information politely.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention politely',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me',
                    order: 1,
                  },
                  {
                    content: 'Sorry to bother you',
                    order: 2,
                  },
                  {
                    content: 'May I ask you something?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Introduce your purpose',
            sentenceGroups: [
              {
                heading: 'Stating purpose',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I need some information',
                    order: 1,
                  },
                  {
                    content: 'I have a quick question',
                    order: 2,
                  },
                  {
                    content: 'I want to ask about ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say thank you and end',
            sentenceGroups: [
              {
                heading: 'Ending politely',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you for your help',
                    order: 1,
                  },
                  {
                    content: 'Thanks for explaining',
                    order: 2,
                  },
                  {
                    content: 'I really appreciate it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Clara',
          age: '20-35',
          role: 'Asking for information politely',
          personalities: [
            {
              trait: 'Helpful',
              value: 90,
            },
            {
              trait: 'Patient',
              value: 60,
            },
            {
              trait: 'Calm',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Meeting at a workshop',
        description:
          'You meet Ms. Natalie during a workshop and start a conversation about learning and interests.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say why you joined',
            sentenceGroups: [
              {
                heading: 'Giving reason',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I joined this workshop because ___',
                    order: 1,
                  },
                  {
                    content: 'I wanted to learn more about ___',
                    order: 2,
                  },
                  {
                    content: 'I’m interested in ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Share learning interest',
            sentenceGroups: [
              {
                heading: 'Sharing interest',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ve been learning ___ recently',
                    order: 1,
                  },
                  {
                    content: 'I want to improve my ___',
                    order: 2,
                  },
                  {
                    content: 'I find ___ really useful',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask about the other person',
            sentenceGroups: [
              {
                heading: 'Asking back',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What about you?',
                    order: 1,
                  },
                  {
                    content: 'What made you join?',
                    order: 2,
                  },
                  {
                    content: 'What are you hoping to learn?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Natalie',
          age: '23-40',
          role: 'Meeting someone at a workshop',
          personalities: [
            {
              trait: 'Open-minded',
              value: 84,
            },
            {
              trait: 'Curious',
              value: 91,
            },
            {
              trait: 'Friendly',
              value: 72,
            },
          ],
        },
      },
      {
        name: 'Meeting through a friend',
        description:
          'At a small gathering, a mutual friend introduces you to Mr. Daniel, and you start a short but meaningful conversation about work and background.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Respond to the introduction politely',
            sentenceGroups: [
              {
                heading: 'Responding to introduction',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It’s great to finally meet you',
                    order: 1,
                  },
                  {
                    content: 'Nice to meet you in person',
                    order: 2,
                  },
                  {
                    content: 'I’ve heard about you from ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Share your current job or main activity',
            sentenceGroups: [
              {
                heading: 'Sharing current role',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m currently working as ___',
                    order: 1,
                  },
                  {
                    content: 'I work in the field of ___',
                    order: 2,
                  },
                  {
                    content: 'These days, I’m focused on ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask a clear question about the other person’s job',
            sentenceGroups: [
              {
                heading: 'Asking about job',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What do you do for a living?',
                    order: 1,
                  },
                  {
                    content: 'What’s your job?',
                    order: 2,
                  },
                  {
                    content: 'What kind of work do you do?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Daniel',
          age: '25-45',
          role: 'Meeting through a mutual friend',
          personalities: [
            {
              trait: 'Polite',
              value: 94,
            },
            {
              trait: 'Attentive',
              value: 81,
            },
            {
              trait: 'Sincere',
              value: 73,
            },
          ],
        },
      },
      {
        name: 'Meeting a new neighbor',
        description:
          'You meet Ms. Linda for the first time in your neighborhood, such as near the entrance or hallway, and start a friendly conversation.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Start the conversation naturally',
            sentenceGroups: [
              {
                heading: 'Starting naturally',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hi, I don’t think we’ve met before',
                    order: 1,
                  },
                  {
                    content: 'Hello, are you new around here?',
                    order: 2,
                  },
                  {
                    content: 'Hi there, nice day, isn’t it?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say how long you have lived here',
            sentenceGroups: [
              {
                heading: 'Saying how long you’ve lived here',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ve lived here for ___ years',
                    order: 1,
                  },
                  {
                    content: 'I just moved here recently',
                    order: 2,
                  },
                  {
                    content: 'I’ve been in this area for a while',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask one question about the neighborhood',
            sentenceGroups: [
              {
                heading: 'Asking about the area',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'How do you like living here?',
                    order: 1,
                  },
                  {
                    content: 'Is it quiet around here?',
                    order: 2,
                  },
                  {
                    content: 'Are there any nice places nearby?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Linda',
          age: '25-50',
          role: 'Greeting a new neighbor',
          personalities: [
            {
              trait: 'Friendly',
              value: 80,
            },
            {
              trait: 'Calm',
              value: 60,
            },
            {
              trait: 'Respectful',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Calling to book a medical appointment',
        description:
          'You call a clinic for the first time during working hours to book an appointment. You greet professionally, clearly explain your request, and ask a specific question about available appointment times.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Open the phone call in a professional way',
            sentenceGroups: [
              {
                heading: 'Opening the call',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hello, this is ___ speaking',
                    order: 1,
                  },
                  {
                    content: 'Good morning, I’m calling the clinic',
                    order: 2,
                  },
                  {
                    content: 'Hi, I’d like to ask about an appointment',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Clearly state that you want to book an appointment',
            sentenceGroups: [
              {
                heading: 'Stating the request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to book an appointment',
                    order: 1,
                  },
                  {
                    content: 'I’m calling to schedule a visit',
                    order: 2,
                  },
                  {
                    content: 'I want to make an appointment with a doctor',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask a question about available dates or time slots',
            sentenceGroups: [
              {
                heading: 'Asking about the schedule',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Do you have any available time this week?',
                    order: 1,
                  },
                  {
                    content: 'Is there an opening on Monday or Tuesday?',
                    order: 2,
                  },
                  {
                    content: 'What time slots are available in the morning?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Olivia',
          age: '25-45',
          role: 'Clinic receptionist',
          personalities: [
            {
              trait: 'Professional',
              value: 91,
            },
            {
              trait: 'Patient',
              value: 85,
            },
            {
              trait: 'Clear-speaking',
              value: 82,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Daily Activities & Routines',
    tag: 'New',
    roleplays: [
      {
        name: 'Morning routine at home',
        description:
          'You are at home in the morning and talk with Mr. Leo about what you usually do after waking up before starting your day.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say when you wake up',
            sentenceGroups: [
              {
                heading: 'Waking up',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I wake up at ___',
                    order: 1,
                  },
                  {
                    content: 'I usually get up at ___ on ___',
                    order: 2,
                  },
                  {
                    content: 'I wake up early/late on ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Mention morning activities',
            sentenceGroups: [
              {
                heading: 'Morning activities',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'After I wake up, I ___',
                    order: 1,
                  },
                  {
                    content: 'I usually ___ before ___',
                    order: 2,
                  },
                  {
                    content: 'The first thing I do in the morning is ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say how you feel',
            sentenceGroups: [
              {
                heading: 'Feelings',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'In the morning, I feel ___',
                    order: 1,
                  },
                  {
                    content: 'I feel ___ when I start my day',
                    order: 2,
                  },
                  {
                    content: 'Mornings make me feel ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Leo',
          age: '18–30',
          role: 'Talking about morning routine',
          personalities: [
            {
              trait: 'Friendly',
              value: 86,
            },
            {
              trait: 'Casual',
              value: 82,
            },
            {
              trait: 'Clear',
              value: 84,
            },
          ],
        },
      },
      {
        name: 'Daily schedule',
        description:
          'During a short break, you and Ms. Hana talk about what a normal day looks like for you.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe a normal day',
            sentenceGroups: [
              {
                heading: 'Normal day',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'On a normal day, I ___',
                    order: 1,
                  },
                  {
                    content: 'I usually ___ during the day',
                    order: 2,
                  },
                  {
                    content: 'My typical day includes ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Talk about work or study',
            sentenceGroups: [
              {
                heading: 'Work / study',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I ___ in the ___',
                    order: 1,
                  },
                  {
                    content: 'My day usually starts with ___',
                    order: 2,
                  },
                  {
                    content: 'I spend most of my day ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Mention a daily habit',
            sentenceGroups: [
              {
                heading: 'Habits',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I usually ___ every day',
                    order: 1,
                  },
                  {
                    content: 'I often ___ after ___',
                    order: 2,
                  },
                  {
                    content: 'One daily habit I have is ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Hana',
          age: '18–30',
          role: 'Talking about daily schedule',
          personalities: [
            {
              trait: 'Organized',
              value: 90,
            },
            {
              trait: 'Friendly',
              value: 80,
            },
            {
              trait: 'Patient',
              value: 85,
            },
          ],
        },
      },
      {
        name: 'After-work routine',
        description:
          'You and Mr. Kevin leave the office together and talk about what you usually do after work.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say when work ends',
            sentenceGroups: [
              {
                heading: 'Finishing work',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I usually finish work at ___',
                    order: 1,
                  },
                  {
                    content: 'My workday ends at ___',
                    order: 2,
                  },
                  {
                    content: 'I stop working around ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Describe after-work activities',
            sentenceGroups: [
              {
                heading: 'Activities',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'After work, I often ___',
                    order: 1,
                  },
                  {
                    content: 'I go ___ to ___',
                    order: 2,
                  },
                  {
                    content: 'Sometimes, I ___ to relax',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Explain the effect',
            sentenceGroups: [
              {
                heading: 'Effect',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It helps me ___',
                    order: 1,
                  },
                  {
                    content: 'This is how I ___ after work',
                    order: 2,
                  },
                  {
                    content: 'It makes me feel more ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Kevin',
          age: '22–35',
          role: 'Talking about after-work routine',
          personalities: [
            {
              trait: 'Relaxed',
              value: 80,
            },
            {
              trait: 'Friendly',
              value: 65,
            },
            {
              trait: 'Open',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Eating habits',
        description:
          'You sit next to Ms. Sofia during lunch break and talk about your usual meals and eating habits on weekdays.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Talk about meals',
            sentenceGroups: [
              {
                heading: 'Meals',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I usually have ___ for ___',
                    order: 1,
                  },
                  {
                    content: 'I often eat ___ at ___',
                    order: 2,
                  },
                  {
                    content: 'My favorite meal of the day is ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say food preferences',
            sentenceGroups: [
              {
                heading: 'Preferences',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I prefer ___',
                    order: 1,
                  },
                  {
                    content: 'I don’t really like ___',
                    order: 2,
                  },
                  {
                    content: 'I enjoy eating ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Mention frequency',
            sentenceGroups: [
              {
                heading: 'Frequency',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I eat out ___',
                    order: 1,
                  },
                  {
                    content: 'I usually ___ at home',
                    order: 2,
                  },
                  {
                    content: 'I order food ___ times a week',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Sofia',
          age: '22–40',
          role: 'Talking about eating habits',
          personalities: [
            {
              trait: 'Health-conscious',
              value: 85,
            },
            {
              trait: 'Calm',
              value: 50,
            },
            {
              trait: 'Friendly',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Managing daily time',
        description:
          'In a coworking space, you talk with Mr. Aaron about how you manage your time during busy weekdays.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain time organization',
            sentenceGroups: [
              {
                heading: 'Organizing time',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I usually plan my day by ___',
                    order: 1,
                  },
                  {
                    content: 'I try to schedule ___ in advance',
                    order: 2,
                  },
                  {
                    content: 'I organize my time using ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Mention a challenge',
            sentenceGroups: [
              {
                heading: 'Challenges',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My biggest challenge is ___',
                    order: 1,
                  },
                  {
                    content: 'I sometimes struggle with ___',
                    order: 2,
                  },
                  {
                    content: 'It’s hard for me to ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Share a method',
            sentenceGroups: [
              {
                heading: 'Methods',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'To manage my time better, I ___',
                    order: 1,
                  },
                  {
                    content: 'I try to ___ to stay organized',
                    order: 2,
                  },
                  {
                    content: 'This helps me ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Aaron',
          age: '25–40',
          role: 'Managing daily time',
          personalities: [
            {
              trait: 'Organized',
              value: 90,
            },
            {
              trait: 'Practical',
              value: 85,
            },
            {
              trait: 'Calm',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Work-life balance',
        description:
          'At a café after work, you and Ms. Rachel talk about balancing work responsibilities and personal time.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe work routine',
            sentenceGroups: [
              {
                heading: 'Work routine',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My work schedule is ___',
                    order: 1,
                  },
                  {
                    content: 'I usually spend ___ hours working each day',
                    order: 2,
                  },
                  {
                    content: 'I work ___ days a week',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Talk about personal time',
            sentenceGroups: [
              {
                heading: 'Personal time',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'In my free time, I ___',
                    order: 1,
                  },
                  {
                    content: 'I try to make time for ___',
                    order: 2,
                  },
                  {
                    content: 'I relax by ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Share an opinion',
            sentenceGroups: [
              {
                heading: 'Opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I believe work-life balance is ___',
                    order: 1,
                  },
                  {
                    content: 'Having personal time helps me ___',
                    order: 2,
                  },
                  {
                    content: 'It’s important to ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Rachel',
          age: '25–45',
          role: 'Balancing work and personal life',
          personalities: [
            {
              trait: 'Thoughtful',
              value: 85,
            },
            {
              trait: 'Open-minded',
              value: 90,
            },
            {
              trait: 'Calm',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Weekend routine',
        description:
          'During a quiet weekend afternoon, you talk with Mr. Thomas about how your weekends differ from weekdays.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Compare weekdays and weekends',
            sentenceGroups: [
              {
                heading: 'Comparison',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Unlike weekdays, my weekends are ___',
                    order: 1,
                  },
                  {
                    content: 'I have more time to ___ on weekends',
                    order: 2,
                  },
                  {
                    content: 'Compared to weekdays, I usually ___ on weekends',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Describe weekend activities',
            sentenceGroups: [
              {
                heading: 'Activities',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I usually spend weekends ___',
                    order: 1,
                  },
                  {
                    content: 'One thing I enjoy doing is ___',
                    order: 2,
                  },
                  {
                    content: 'During the weekend, I often ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Express preference',
            sentenceGroups: [
              {
                heading: 'Preference',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I prefer weekends because ___',
                    order: 1,
                  },
                  {
                    content: 'Weekends allow me to ___',
                    order: 2,
                  },
                  {
                    content: 'What I like most about weekends is that ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Thomas',
          age: '28–50',
          role: 'Weekend routines',
          personalities: [
            {
              trait: 'Reflective',
              value: 85,
            },
            {
              trait: 'Relaxed',
              value: 50,
            },
            {
              trait: 'Friendly',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Reflecting on daily habits',
        description:
          'In a quiet evening setting, you and Ms. Eleanor reflect on daily habits and how they affect productivity and well-being.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe current habits',
            sentenceGroups: [
              {
                heading: 'Current habits',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My daily routine is ___',
                    order: 1,
                  },
                  {
                    content: 'I tend to ___ every day',
                    order: 2,
                  },
                  {
                    content: 'I usually ___ without thinking',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Reflect on impact',
            sentenceGroups: [
              {
                heading: 'Impact',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'This habit affects my ___',
                    order: 1,
                  },
                  {
                    content: 'It has a ___ impact on ___',
                    order: 2,
                  },
                  {
                    content: 'Because of this habit, I feel ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Mention improvement',
            sentenceGroups: [
              {
                heading: 'Improvement',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I would like to improve ___',
                    order: 1,
                  },
                  {
                    content: 'In the future, I plan to ___',
                    order: 2,
                  },
                  {
                    content: 'I’m trying to change ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Eleanor',
          age: '30–55',
          role: 'Reflecting on daily habits',
          personalities: [
            {
              trait: 'Reflective',
              value: 90,
            },
            {
              trait: 'Calm',
              value: 85,
            },
            {
              trait: 'Clear-thinking',
              value: 85,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Places & Directions',
    tag: 'New',
    roleplays: [
      {
        name: 'Asking for a nearby place',
        description:
          'You are on the street and want to find a common place nearby, such as a restroom or a café. You ask Mr. Ben for help.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention politely',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me',
                    order: 1,
                  },
                  {
                    content: 'Sorry',
                    order: 2,
                  },
                  {
                    content: 'Hello',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask where a place is',
            sentenceGroups: [
              {
                heading: 'Asking for a place',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Where is the ___?',
                    order: 1,
                  },
                  {
                    content: 'Is there a ___ near here?',
                    order: 2,
                  },
                  {
                    content: 'Can you help me find the ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say thank you',
            sentenceGroups: [
              {
                heading: 'Saying thanks',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you',
                    order: 1,
                  },
                  {
                    content: 'Thanks a lot',
                    order: 2,
                  },
                  {
                    content: 'Thank you very much',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Ben',
          age: '18-30',
          role: 'Asking for a nearby place',
          personalities: [
            {
              trait: 'Friendly',
              value: 82,
            },
            {
              trait: 'Polite',
              value: 85,
            },
            {
              trait: 'Clear-speaking',
              value: 81,
            },
          ],
        },
      },
      {
        name: 'Finding a room in a building',
        description:
          'You are inside a building and want to find a specific room or floor. You ask Ms. Lily for directions.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say what you are looking for',
            sentenceGroups: [
              {
                heading: 'Stating purpose',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m looking for ___',
                    order: 1,
                  },
                  {
                    content: 'I need to find ___',
                    order: 2,
                  },
                  {
                    content: 'I want to go to ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about the location',
            sentenceGroups: [
              {
                heading: 'Asking location',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Where is it?',
                    order: 1,
                  },
                  {
                    content: 'Which floor is it on?',
                    order: 2,
                  },
                  {
                    content: 'Is it on this floor?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm understanding',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, thank you',
                    order: 1,
                  },
                  {
                    content: 'I see',
                    order: 2,
                  },
                  {
                    content: 'Got it, thanks',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Lily',
          age: '18-30',
          role: 'Finding a place in a building',
          personalities: [
            {
              trait: 'Helpful',
              value: 82,
            },
            {
              trait: 'Patient',
              value: 89,
            },
            {
              trait: 'Friendly',
              value: 84,
            },
          ],
        },
      },
      {
        name: 'Asking for street directions',
        description:
          'You are walking in an unfamiliar area and need directions to a specific place. You stop Mr. Alex to ask for help.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Introduce the problem',
            sentenceGroups: [
              {
                heading: 'Introducing the problem',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m a bit lost',
                    order: 1,
                  },
                  {
                    content: 'I’m not from around here',
                    order: 2,
                  },
                  {
                    content: 'I can’t find ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask how to get there',
            sentenceGroups: [
              {
                heading: 'Asking directions',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'How do I get to ___?',
                    order: 1,
                  },
                  {
                    content: 'Can you tell me the way to ___?',
                    order: 2,
                  },
                  {
                    content: 'Is it far from here?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'React to directions',
            sentenceGroups: [
              {
                heading: 'Reacting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, I understand',
                    order: 1,
                  },
                  {
                    content: 'That sounds clear',
                    order: 2,
                  },
                  {
                    content: 'Thanks, that helps a lot',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Alex',
          age: '20-35',
          role: 'Asking for street directions',
          personalities: [
            {
              trait: 'Calm',
              value: 84,
            },
            {
              trait: 'Polite',
              value: 72,
            },
            {
              trait: 'Attentive',
              value: 82,
            },
          ],
        },
      },
      {
        name: 'Confirming directions',
        description:
          'After receiving directions, you repeat the main steps and ask Ms. Nina to confirm that you understood correctly.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Repeat key directions',
            sentenceGroups: [
              {
                heading: 'Repeating directions',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'So I go straight and then ___',
                    order: 1,
                  },
                  {
                    content: 'First I ___, then ___',
                    order: 2,
                  },
                  {
                    content: 'I should turn ___, right?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for confirmation',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Is that correct?',
                    order: 1,
                  },
                  {
                    content: 'Did I get it right?',
                    order: 2,
                  },
                  {
                    content: 'Am I missing anything?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Thank the speaker',
            sentenceGroups: [
              {
                heading: 'Thanking',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thanks for your help',
                    order: 1,
                  },
                  {
                    content: 'I appreciate it',
                    order: 2,
                  },
                  {
                    content: 'Thank you so much',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Nina',
          age: '20-40',
          role: 'Confirming directions',
          personalities: [
            {
              trait: 'Clear-thinking',
              value: 86,
            },
            {
              trait: 'Patient',
              value: 92,
            },
            {
              trait: 'Friendly',
              value: 81,
            },
          ],
        },
      },
      {
        name: 'Asking about distance and travel time',
        description:
          'You want to know how far a place is and how long it takes to get there by different means of transport.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Ask about distance',
            sentenceGroups: [
              {
                heading: 'Distance',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'How far is it from here?',
                    order: 1,
                  },
                  {
                    content: 'Is it within walking distance?',
                    order: 2,
                  },
                  {
                    content: 'Is it far away?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about travel time',
            sentenceGroups: [
              {
                heading: 'Time',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'How long does it take to get there?',
                    order: 1,
                  },
                  {
                    content: 'How long by bus or taxi?',
                    order: 2,
                  },
                  {
                    content: 'Does it take more than ___ minutes?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Decide what to do',
            sentenceGroups: [
              {
                heading: 'Decision',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I think I’ll walk',
                    order: 1,
                  },
                  {
                    content: 'I’ll take a taxi then',
                    order: 2,
                  },
                  {
                    content: 'That sounds reasonable',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Oliver',
          age: '25-45',
          role: 'Asking about distance and time',
          personalities: [
            {
              trait: 'Practical',
              value: 86,
            },
            {
              trait: 'Calm',
              value: 83,
            },
            {
              trait: 'Polite',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Understanding complex directions',
        description:
          'You receive multi-step directions and need to understand and follow them correctly.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Summarize the directions',
            sentenceGroups: [
              {
                heading: 'Summarizing',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'So the main steps are ___',
                    order: 1,
                  },
                  {
                    content: 'Basically, I should ___',
                    order: 2,
                  },
                  {
                    content: 'Let me check if I understand',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for clarification',
            sentenceGroups: [
              {
                heading: 'Clarifying',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you repeat that part?',
                    order: 1,
                  },
                  {
                    content: 'What do you mean by ___?',
                    order: 2,
                  },
                  {
                    content: 'Should I turn left or right there?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm the destination',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Then I’ll see the ___',
                    order: 1,
                  },
                  {
                    content: 'That’s the place, right?',
                    order: 2,
                  },
                  {
                    content: 'I won’t miss it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Paula',
          age: '25-45',
          role: 'Understanding complex directions',
          personalities: [
            {
              trait: 'Organized',
              value: 90,
            },
            {
              trait: 'Helpful',
              value: 82,
            },
            {
              trait: 'Calm',
              value: 76,
            },
          ],
        },
      },
      {
        name: 'Choosing the best route',
        description:
          'You compare different routes based on traffic, time, and convenience to choose the best option.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe your situation',
            sentenceGroups: [
              {
                heading: 'Situation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m trying to get to ___ during rush hour',
                    order: 1,
                  },
                  {
                    content: 'I want to avoid traffic',
                    order: 2,
                  },
                  {
                    content: 'I need the fastest option',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for recommendations',
            sentenceGroups: [
              {
                heading: 'Recommendation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Which route would you suggest?',
                    order: 1,
                  },
                  {
                    content: 'Is there a better way to go?',
                    order: 2,
                  },
                  {
                    content: 'What’s the most convenient option?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond with reasoning',
            sentenceGroups: [
              {
                heading: 'Reasoning',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That makes sense because ___',
                    order: 1,
                  },
                  {
                    content: 'I agree with that choice',
                    order: 2,
                  },
                  {
                    content: 'I’ll go with that route',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Henry',
          age: '30-55',
          role: 'Choosing the best route',
          personalities: [
            {
              trait: 'Analytical',
              value: 92,
            },
            {
              trait: 'Calm',
              value: 80,
            },
            {
              trait: 'Clear-speaking',
              value: 82,
            },
          ],
        },
      },
      {
        name: 'Giving precise directions',
        description:
          'You ask for and receive very detailed directions using landmarks, alternatives, and warnings.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain your destination clearly',
            sentenceGroups: [
              {
                heading: 'Destination',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m trying to reach ___, near ___',
                    order: 1,
                  },
                  {
                    content: 'My destination is close to ___',
                    order: 2,
                  },
                  {
                    content: 'I need very precise directions',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about landmarks and alternatives',
            sentenceGroups: [
              {
                heading: 'Landmarks & alternatives',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Are there any landmarks I should look for?',
                    order: 1,
                  },
                  {
                    content: 'Is there an alternative route?',
                    order: 2,
                  },
                  {
                    content: 'What should I do if I miss a turn?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm understanding',
            sentenceGroups: [
              {
                heading: 'Confirmation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That’s very clear',
                    order: 1,
                  },
                  {
                    content: 'I feel confident finding it now',
                    order: 2,
                  },
                  {
                    content: 'Thank you for the detailed explanation',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Victoria',
          age: '35-60',
          role: 'Giving precise directions',
          personalities: [
            {
              trait: 'Precise',
              value: 90,
            },
            {
              trait: 'Professional',
              value: 87,
            },
            {
              trait: 'Thoughtful',
              value: 84,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Shopping & Services',
    tag: 'New',
    roleplays: [
      {
        name: 'Buying something simple',
        description:
          'You are inside a small local shop buying a daily item such as water or snacks. You approach Ms. Lily, the shop assistant standing behind the counter, to ask for the item politely.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Greet the shop assistant',
            sentenceGroups: [
              {
                heading: 'Greeting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hello',
                    order: 1,
                  },
                  {
                    content: 'Hi',
                    order: 2,
                  },
                  {
                    content: 'Excuse me',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for an item',
            sentenceGroups: [
              {
                heading: 'Asking for an item',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I want to buy ___',
                    order: 1,
                  },
                  {
                    content: 'Do you have ___?',
                    order: 2,
                  },
                  {
                    content: 'I’m looking for ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say thank you',
            sentenceGroups: [
              {
                heading: 'Saying thanks',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you',
                    order: 1,
                  },
                  {
                    content: 'Thanks a lot',
                    order: 2,
                  },
                  {
                    content: 'Thank you very much',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Lily',
          age: '18-30',
          role: 'Shop assistant',
          personalities: [
            {
              trait: 'Friendly',
              value: 88,
            },
            {
              trait: 'Helpful',
              value: 92,
            },
            {
              trait: 'Patient',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Asking the price',
        description:
          'You are standing in front of a product display in a convenience store. You ask Mr. Tom, a nearby staff member, about the price before deciding to buy.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention politely',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me',
                    order: 1,
                  },
                  {
                    content: 'Sorry',
                    order: 2,
                  },
                  {
                    content: 'Hi there',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about the price',
            sentenceGroups: [
              {
                heading: 'Asking the price',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'How much is this?',
                    order: 1,
                  },
                  {
                    content: 'What’s the price of this?',
                    order: 2,
                  },
                  {
                    content: 'How much does it cost?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'React to the price',
            sentenceGroups: [
              {
                heading: 'Reacting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, thanks',
                    order: 1,
                  },
                  {
                    content: 'That’s fine',
                    order: 2,
                  },
                  {
                    content: 'I see, thank you',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Tom',
          age: '20-35',
          role: 'Store staff',
          personalities: [
            {
              trait: 'Clear-speaking',
              value: 85,
            },
            {
              trait: 'Friendly',
              value: 70,
            },
            {
              trait: 'Efficient',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Asking for size or color',
        description:
          'You are inside a clothing store trying on clothes. You talk to Ms. Hannah, the shop assistant nearby, to ask about different sizes and colors.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Ask about size',
            sentenceGroups: [
              {
                heading: 'Asking about size',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Do you have this in size ___?',
                    order: 1,
                  },
                  {
                    content: 'Is there a bigger size?',
                    order: 2,
                  },
                  {
                    content: 'Can I try size ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about color',
            sentenceGroups: [
              {
                heading: 'Asking about color',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Do you have this in another color?',
                    order: 1,
                  },
                  {
                    content: 'Is it available in black?',
                    order: 2,
                  },
                  {
                    content: 'What colors do you have?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond politely',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That’s perfect',
                    order: 1,
                  },
                  {
                    content: 'I’ll take it',
                    order: 2,
                  },
                  {
                    content: 'Let me think about it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Hannah',
          age: '22-35',
          role: 'Clothing shop assistant',
          personalities: [
            {
              trait: 'Patient',
              value: 90,
            },
            {
              trait: 'Attentive',
              value: 85,
            },
            {
              trait: 'Friendly',
              value: 65,
            },
          ],
        },
      },
      {
        name: 'Asking for help in a store',
        description:
          'You are inside a large supermarket or shopping mall and cannot find a product. You approach Mr. Kevin at the service counter to ask for directions.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain what you need',
            sentenceGroups: [
              {
                heading: 'Explaining need',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I need some help',
                    order: 1,
                  },
                  {
                    content: 'I’m looking for ___',
                    order: 2,
                  },
                  {
                    content: 'I can’t find ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask where something is',
            sentenceGroups: [
              {
                heading: 'Asking location',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Where can I find ___?',
                    order: 1,
                  },
                  {
                    content: 'Which floor is ___ on?',
                    order: 2,
                  },
                  {
                    content: 'Is it near here?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Say thank you politely',
            sentenceGroups: [
              {
                heading: 'Saying thanks',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thanks for your help',
                    order: 1,
                  },
                  {
                    content: 'Thank you very much',
                    order: 2,
                  },
                  {
                    content: 'I appreciate it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Kevin',
          age: '25-40',
          role: 'Service counter staff',
          personalities: [
            {
              trait: 'Professional',
              value: 88,
            },
            {
              trait: 'Helpful',
              value: 92,
            },
            {
              trait: 'Calm',
              value: 65,
            },
          ],
        },
      },
      {
        name: 'Comparing products',
        description:
          'You are in an electronics store comparing two similar products. You ask Ms. Sophia, a staff member with product expertise, to help you understand the differences before choosing.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Ask about differences',
            sentenceGroups: [
              {
                heading: 'Asking differences',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What’s the difference between these two?',
                    order: 1,
                  },
                  {
                    content: 'How is this one different?',
                    order: 2,
                  },
                  {
                    content: 'Which one is better?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for a recommendation',
            sentenceGroups: [
              {
                heading: 'Asking recommendation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Which one do you recommend?',
                    order: 1,
                  },
                  {
                    content: 'What would you suggest?',
                    order: 2,
                  },
                  {
                    content: 'Which is more popular?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'State your preference',
            sentenceGroups: [
              {
                heading: 'Stating preference',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I prefer this one',
                    order: 1,
                  },
                  {
                    content: 'This suits me better',
                    order: 2,
                  },
                  {
                    content: 'I’ll go with this option',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Sophia',
          age: '25-45',
          role: 'Electronics store staff',
          personalities: [
            {
              trait: 'Knowledgeable',
              value: 95,
            },
            {
              trait: 'Patient',
              value: 80,
            },
            {
              trait: 'Consultative',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Requesting a service',
        description:
          'You are sitting at a barber shop or service salon. You explain to Mr. Alex, the service provider, exactly what kind of service you would like.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain your request',
            sentenceGroups: [
              {
                heading: 'Explaining request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to get ___',
                    order: 1,
                  },
                  {
                    content: 'I need a service for ___',
                    order: 2,
                  },
                  {
                    content: 'I want to have ___ done',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Add details',
            sentenceGroups: [
              {
                heading: 'Adding details',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Not too short, please',
                    order: 1,
                  },
                  {
                    content: 'Something simple and clean',
                    order: 2,
                  },
                  {
                    content: 'I prefer it this way',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm understanding',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Does that sound okay?',
                    order: 1,
                  },
                  {
                    content: 'Is that possible?',
                    order: 2,
                  },
                  {
                    content: 'Do you understand what I mean?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Alex',
          age: '28-45',
          role: 'Barber / service provider',
          personalities: [
            {
              trait: 'Attentive',
              value: 92,
            },
            {
              trait: 'Professional',
              value: 80,
            },
            {
              trait: 'Friendly',
              value: 68,
            },
          ],
        },
      },
      {
        name: 'Returning or exchanging an item',
        description:
          'You return to the store’s customer service desk to speak with Ms. Laura about returning or exchanging a product that has an issue.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain the issue',
            sentenceGroups: [
              {
                heading: 'Explaining issue',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I bought this yesterday, but ___',
                    order: 1,
                  },
                  {
                    content: 'There seems to be a problem with ___',
                    order: 2,
                  },
                  {
                    content: 'This item doesn’t work properly',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'State what you want',
            sentenceGroups: [
              {
                heading: 'Stating request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to exchange it',
                    order: 1,
                  },
                  {
                    content: 'I’d prefer a refund',
                    order: 2,
                  },
                  {
                    content: 'Can I get a replacement?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond to the solution',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That works for me',
                    order: 1,
                  },
                  {
                    content: 'I understand',
                    order: 2,
                  },
                  {
                    content: 'Thank you for your help',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Laura',
          age: '30-50',
          role: 'Customer service staff',
          personalities: [
            {
              trait: 'Problem-solving',
              value: 90,
            },
            {
              trait: 'Calm',
              value: 85,
            },
            {
              trait: 'Professional',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Making a formal service request',
        description:
          'You are speaking with Mr. Oliver, a service manager, either in a private office or over a formal service call, to make a detailed service request and ask about procedures.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Open the conversation professionally',
            sentenceGroups: [
              {
                heading: 'Professional opening',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Good afternoon, I’d like to discuss a service request',
                    order: 1,
                  },
                  {
                    content: 'I’m contacting you regarding ___',
                    order: 2,
                  },
                  {
                    content: 'I’d like to inquire about your services',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Clearly explain the service request',
            sentenceGroups: [
              {
                heading: 'Explaining request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I would like to request ___',
                    order: 1,
                  },
                  {
                    content: 'I’m looking for a service that ___',
                    order: 2,
                  },
                  {
                    content: 'My expectation is that ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask about process or timeline',
            sentenceGroups: [
              {
                heading: 'Asking about process',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you explain the next steps?',
                    order: 1,
                  },
                  {
                    content: 'How long does the process usually take?',
                    order: 2,
                  },
                  {
                    content: 'What should I prepare in advance?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Oliver',
          age: '35-55',
          role: 'Service manager',
          personalities: [
            {
              trait: 'Authoritative',
              value: 70,
            },
            {
              trait: 'Clear-speaking',
              value: 95,
            },
            {
              trait: 'Respectful',
              value: 85,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Work & Study Communication',
    tag: 'New',
    roleplays: [
      {
        name: 'Introducing yourself in class',
        description:
          'You are sitting in a classroom before the first lesson of a new course at university. You turn to Ms. Anna, who is sitting next to you, to introduce yourself and start a simple conversation.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Say hello politely',
            sentenceGroups: [
              {
                heading: 'Greeting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hi',
                    order: 1,
                  },
                  {
                    content: 'Hello',
                    order: 2,
                  },
                  {
                    content: 'Excuse me',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say your name',
            sentenceGroups: [
              {
                heading: 'Saying your name',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My name is ___',
                    order: 1,
                  },
                  {
                    content: 'I’m ___',
                    order: 2,
                  },
                  {
                    content: 'You can call me ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask the other person’s name',
            sentenceGroups: [
              {
                heading: 'Asking name',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What’s your name?',
                    order: 1,
                  },
                  {
                    content: 'May I know your name?',
                    order: 2,
                  },
                  {
                    content: 'And you?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Anna',
          age: '18-25',
          role: 'Classmate',
          personalities: [
            {
              trait: 'Friendly',
              value: 75,
            },
            {
              trait: 'Supportive',
              value: 60,
            },
            {
              trait: 'Calm',
              value: 85,
            },
          ],
        },
      },
      {
        name: 'Small talk at the office',
        description:
          'You are at the office pantry during a short break. You meet Mr. Ben, a colleague from another team, and start a brief and friendly conversation.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Start a casual greeting',
            sentenceGroups: [
              {
                heading: 'Greeting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hi',
                    order: 1,
                  },
                  {
                    content: 'Hello',
                    order: 2,
                  },
                  {
                    content: 'Hey there',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Comment on the situation',
            sentenceGroups: [
              {
                heading: 'Commenting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It’s quite busy today',
                    order: 1,
                  },
                  {
                    content: 'The office is quiet today',
                    order: 2,
                  },
                  {
                    content: 'Looks like everyone is working hard',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'End the conversation politely',
            sentenceGroups: [
              {
                heading: 'Ending',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Nice talking to you',
                    order: 1,
                  },
                  {
                    content: 'See you later',
                    order: 2,
                  },
                  {
                    content: 'Have a good day',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Ben',
          age: '20-30',
          role: 'Colleague',
          personalities: [
            {
              trait: 'Polite',
              value: 80,
            },
            {
              trait: 'Attentive',
              value: 70,
            },
            {
              trait: 'Reserved',
              value: 65,
            },
          ],
        },
      },
      {
        name: 'Discussing a simple task',
        description:
          'You and Ms. Clara are working together on a small team assignment at work. You want to clarify what task you should handle.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Ask about your task',
            sentenceGroups: [
              {
                heading: 'Asking task',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What should I work on?',
                    order: 1,
                  },
                  {
                    content: 'Which part is mine?',
                    order: 2,
                  },
                  {
                    content: 'What do you need me to do?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Confirm understanding',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'So I’ll handle ___, right?',
                    order: 1,
                  },
                  {
                    content: 'Let me check if I understand',
                    order: 2,
                  },
                  {
                    content: 'Just to confirm ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond positively',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, got it',
                    order: 1,
                  },
                  {
                    content: 'That sounds good',
                    order: 2,
                  },
                  {
                    content: 'No problem',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Clara',
          age: '22-35',
          role: 'Team member',
          personalities: [
            {
              trait: 'Cooperative',
              value: 85,
            },
            {
              trait: 'Clear-speaking',
              value: 70,
            },
            {
              trait: 'Patient',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Asking about an assignment',
        description:
          'After class at university, you approach Mr. Daniel, your lecturer, to ask for clarification about an assignment deadline and requirements.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention politely',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me, sir',
                    order: 1,
                  },
                  {
                    content: 'May I ask you a question?',
                    order: 2,
                  },
                  {
                    content: 'Sorry to bother you',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about the assignment',
            sentenceGroups: [
              {
                heading: 'Asking assignment',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I have a question about the assignment',
                    order: 1,
                  },
                  {
                    content: 'When is the deadline?',
                    order: 2,
                  },
                  {
                    content: 'What are the requirements?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Thank and end',
            sentenceGroups: [
              {
                heading: 'Ending',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you for your time',
                    order: 1,
                  },
                  {
                    content: 'That helps a lot',
                    order: 2,
                  },
                  {
                    content: 'I appreciate it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Daniel',
          age: '30-55',
          role: 'University lecturer',
          personalities: [
            {
              trait: 'Professional',
              value: 80,
            },
            {
              trait: 'Approachable',
              value: 65,
            },
            {
              trait: 'Structured',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Sharing progress in a project',
        description:
          'You are in a small meeting room with your project team. You update Ms. Emily about your current progress and mention a small issue.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Share your progress',
            sentenceGroups: [
              {
                heading: 'Sharing progress',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ve finished working on ___',
                    order: 1,
                  },
                  {
                    content: 'I’m almost done with ___',
                    order: 2,
                  },
                  {
                    content: 'I’ve made good progress on ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Mention a difficulty',
            sentenceGroups: [
              {
                heading: 'Mentioning issue',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I had a small issue with ___',
                    order: 1,
                  },
                  {
                    content: 'There’s one challenge so far',
                    order: 2,
                  },
                  {
                    content: 'I’m a bit stuck on ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask for feedback',
            sentenceGroups: [
              {
                heading: 'Asking feedback',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What do you think?',
                    order: 1,
                  },
                  {
                    content: 'Do you have any suggestions?',
                    order: 2,
                  },
                  {
                    content: 'Does this look okay to you?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Emily',
          age: '23-35',
          role: 'Project teammate',
          personalities: [
            {
              trait: 'Open-minded',
              value: 80,
            },
            {
              trait: 'Collaborative',
              value: 90,
            },
            {
              trait: 'Direct',
              value: 65,
            },
          ],
        },
      },
      {
        name: 'Asking for clarification at work',
        description:
          'During a short one-on-one meeting in the office, you ask Mr. Kevin to clarify expectations for a task you’ve been assigned.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'State what you understand',
            sentenceGroups: [
              {
                heading: 'Stating understanding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'As I understand it, ___',
                    order: 1,
                  },
                  {
                    content: 'From what I know ___',
                    order: 2,
                  },
                  {
                    content: 'I believe the goal is ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for clarification',
            sentenceGroups: [
              {
                heading: 'Asking clarification',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you clarify ___?',
                    order: 1,
                  },
                  {
                    content: 'What exactly do you expect?',
                    order: 2,
                  },
                  {
                    content: 'Should I focus more on ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm next steps',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ll proceed with ___ then',
                    order: 1,
                  },
                  {
                    content: 'That makes sense',
                    order: 2,
                  },
                  {
                    content: 'Thanks for clarifying',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Kevin',
          age: '30-50',
          role: 'Direct manager',
          personalities: [
            {
              trait: 'Professional',
              value: 90,
            },
            {
              trait: 'Result-oriented',
              value: 85,
            },
            {
              trait: 'Straightforward',
              value: 70,
            },
          ],
        },
      },
      {
        name: 'Discussing workload or study plan',
        description:
          'You have a scheduled meeting in a quiet office with Ms. Laura to discuss your workload or study plan and possible adjustments.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain your current situation',
            sentenceGroups: [
              {
                heading: 'Explaining situation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Lately, my workload has been ___',
                    order: 1,
                  },
                  {
                    content: 'I’m currently handling several tasks',
                    order: 2,
                  },
                  {
                    content: 'My schedule has been quite full',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Express concern or difficulty',
            sentenceGroups: [
              {
                heading: 'Expressing concern',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m worried about ___',
                    order: 1,
                  },
                  {
                    content: 'It’s been challenging to ___',
                    order: 2,
                  },
                  {
                    content: 'I’m feeling a bit overwhelmed',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask for advice',
            sentenceGroups: [
              {
                heading: 'Asking advice',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What would you suggest?',
                    order: 1,
                  },
                  {
                    content: 'Do you have any advice?',
                    order: 2,
                  },
                  {
                    content: 'How should I prioritize this?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Laura',
          age: '28-45',
          role: 'HR / Academic advisor',
          personalities: [
            {
              trait: 'Empathetic',
              value: 80,
            },
            {
              trait: 'Professional',
              value: 85,
            },
            {
              trait: 'Advisory',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Making a formal request or proposal',
        description:
          'You are in a formal meeting or sending a spoken request during office hours to Mr. Oliver to propose an idea or request approval.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Open the conversation formally',
            sentenceGroups: [
              {
                heading: 'Formal opening',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you for taking the time to meet with me',
                    order: 1,
                  },
                  {
                    content: 'I’d like to discuss a proposal',
                    order: 2,
                  },
                  {
                    content: 'I appreciate this opportunity',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Present your request or proposal clearly',
            sentenceGroups: [
              {
                heading: 'Presenting request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I would like to propose ___',
                    order: 1,
                  },
                  {
                    content: 'My suggestion is to ___',
                    order: 2,
                  },
                  {
                    content: 'I believe this approach would ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask about the decision process',
            sentenceGroups: [
              {
                heading: 'Asking process',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What would be the next steps?',
                    order: 1,
                  },
                  {
                    content: 'When can I expect a decision?',
                    order: 2,
                  },
                  {
                    content: 'Is there anything I should prepare further?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Oliver',
          age: '40-60',
          role: 'Senior manager / professor',
          personalities: [
            {
              trait: 'Authoritative',
              value: 75,
            },
            {
              trait: 'Clear-thinking',
              value: 90,
            },
            {
              trait: 'Respectful',
              value: 85,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Appointments & Scheduling',
    tag: 'New',
    roleplays: [
      {
        name: 'Making a simple appointment',
        description:
          'You are calling a small clinic to make a basic appointment with the receptionist for the first time.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Greet politely',
            sentenceGroups: [
              {
                heading: 'Greeting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Hello',
                    order: 1,
                  },
                  {
                    content: 'Hi',
                    order: 2,
                  },
                  {
                    content: 'Good morning',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say you want to make an appointment',
            sentenceGroups: [
              {
                heading: 'Making appointment',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I want to make an appointment',
                    order: 1,
                  },
                  {
                    content: 'I need to see a doctor',
                    order: 2,
                  },
                  {
                    content: 'Can I book a time?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm the time',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Yes, that’s fine',
                    order: 1,
                  },
                  {
                    content: 'That works for me',
                    order: 2,
                  },
                  {
                    content: 'Thank you',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Anna',
          age: '18-30',
          role: 'Receptionist',
          personalities: [
            {
              trait: 'Friendly',
              value: 88,
            },
            {
              trait: 'Polite',
              value: 82,
            },
            {
              trait: 'Patient',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Asking about available times',
        description:
          'You are at a service desk and ask the staff about available appointment times.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Ask about availability',
            sentenceGroups: [
              {
                heading: 'Asking availability',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Are there any available times?',
                    order: 1,
                  },
                  {
                    content: 'When are you available?',
                    order: 2,
                  },
                  {
                    content: 'Do you have time today?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Listen to options',
            sentenceGroups: [
              {
                heading: 'Listening',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay',
                    order: 1,
                  },
                  {
                    content: 'I see',
                    order: 2,
                  },
                  {
                    content: 'That sounds good',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Choose a time',
            sentenceGroups: [
              {
                heading: 'Choosing',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ll take this time',
                    order: 1,
                  },
                  {
                    content: 'That time is good',
                    order: 2,
                  },
                  {
                    content: 'Yes, please',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Ben',
          age: '20-35',
          role: 'Office assistant',
          personalities: [
            {
              trait: 'Clear-speaking',
              value: 85,
            },
            {
              trait: 'Helpful',
              value: 80,
            },
            {
              trait: 'Friendly',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Booking an appointment in person',
        description:
          'You are at a hair salon talking directly to the receptionist to book an appointment.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain what service you need',
            sentenceGroups: [
              {
                heading: 'Explaining service',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like a haircut',
                    order: 1,
                  },
                  {
                    content: 'I want to book a service',
                    order: 2,
                  },
                  {
                    content: 'I need an appointment',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for a date and time',
            sentenceGroups: [
              {
                heading: 'Asking date & time',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Is tomorrow available?',
                    order: 1,
                  },
                  {
                    content: 'Do you have time in the afternoon?',
                    order: 2,
                  },
                  {
                    content: 'What about this weekend?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm details',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That’s perfect',
                    order: 1,
                  },
                  {
                    content: 'Yes, please',
                    order: 2,
                  },
                  {
                    content: 'Thank you very much',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Clara',
          age: '22-35',
          role: 'Salon receptionist',
          personalities: [
            {
              trait: 'Friendly',
              value: 85,
            },
            {
              trait: 'Attentive',
              value: 80,
            },
            {
              trait: 'Patient',
              value: 78,
            },
          ],
        },
      },
      {
        name: 'Rescheduling an appointment',
        description:
          'You call a clinic because you need to change the time of your existing appointment.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain the reason',
            sentenceGroups: [
              {
                heading: 'Explaining reason',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I need to change my appointment',
                    order: 1,
                  },
                  {
                    content: 'Something came up',
                    order: 2,
                  },
                  {
                    content: 'I can’t come at that time',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask to change the time',
            sentenceGroups: [
              {
                heading: 'Rescheduling',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Can I move it to another day?',
                    order: 1,
                  },
                  {
                    content: 'Is there another time available?',
                    order: 2,
                  },
                  {
                    content: 'Could we reschedule?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm new schedule',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That works for me',
                    order: 1,
                  },
                  {
                    content: 'Yes, that’s fine',
                    order: 2,
                  },
                  {
                    content: 'Thank you for your help',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Daniel',
          age: '25-40',
          role: 'Clinic staff',
          personalities: [
            {
              trait: 'Professional',
              value: 82,
            },
            {
              trait: 'Calm',
              value: 80,
            },
            {
              trait: 'Helpful',
              value: 85,
            },
          ],
        },
      },
      {
        name: 'Confirming appointment details',
        description:
          'You receive a call from customer support to confirm the details of your upcoming appointment.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Confirm date and time',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Yes, that’s correct',
                    order: 1,
                  },
                  {
                    content: 'That’s my appointment',
                    order: 2,
                  },
                  {
                    content: 'I confirm the time',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask about location or preparation',
            sentenceGroups: [
              {
                heading: 'Asking details',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Where should I go?',
                    order: 1,
                  },
                  {
                    content: 'Do I need to prepare anything?',
                    order: 2,
                  },
                  {
                    content: 'Who will I meet?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond clearly',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Understood',
                    order: 1,
                  },
                  {
                    content: 'That’s clear',
                    order: 2,
                  },
                  {
                    content: 'Thank you for the information',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Emily',
          age: '25-45',
          role: 'Customer support agent',
          personalities: [
            {
              trait: 'Professional',
              value: 85,
            },
            {
              trait: 'Clear-speaking',
              value: 88,
            },
            {
              trait: 'Supportive',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Managing multiple appointments',
        description:
          'You talk to a service coordinator to manage and arrange several appointments efficiently.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain your schedule',
            sentenceGroups: [
              {
                heading: 'Explaining schedule',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I have several appointments',
                    order: 1,
                  },
                  {
                    content: 'I need to arrange my schedule',
                    order: 2,
                  },
                  {
                    content: 'I’m available on these days',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for suggestions',
            sentenceGroups: [
              {
                heading: 'Asking suggestions',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What do you recommend?',
                    order: 1,
                  },
                  {
                    content: 'What’s the best option?',
                    order: 2,
                  },
                  {
                    content: 'How can we arrange this?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm arrangement',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That sounds good',
                    order: 1,
                  },
                  {
                    content: 'Let’s do that',
                    order: 2,
                  },
                  {
                    content: 'I agree with this plan',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. James',
          age: '28-45',
          role: 'Service coordinator',
          personalities: [
            {
              trait: 'Organized',
              value: 90,
            },
            {
              trait: 'Professional',
              value: 85,
            },
            {
              trait: 'Friendly',
              value: 78,
            },
          ],
        },
      },
      {
        name: 'Handling a missed appointment',
        description:
          'You speak with a front desk manager after missing an appointment and want to rebook politely.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Apologize',
            sentenceGroups: [
              {
                heading: 'Apologizing',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m sorry for missing my appointment',
                    order: 1,
                  },
                  {
                    content: 'I apologize for the inconvenience',
                    order: 2,
                  },
                  {
                    content: 'Sorry about that',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Explain the situation',
            sentenceGroups: [
              {
                heading: 'Explaining',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I had an emergency',
                    order: 1,
                  },
                  {
                    content: 'There was a problem',
                    order: 2,
                  },
                  {
                    content: 'I couldn’t make it',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Request a new appointment',
            sentenceGroups: [
              {
                heading: 'Requesting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Can I rebook?',
                    order: 1,
                  },
                  {
                    content: 'Is it possible to schedule again?',
                    order: 2,
                  },
                  {
                    content: 'I’d like to make a new appointment',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Rachel',
          age: '30-50',
          role: 'Front desk manager',
          personalities: [
            {
              trait: 'Professional',
              value: 90,
            },
            {
              trait: 'Problem-solving',
              value: 85,
            },
            {
              trait: 'Calm',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Requesting a formal scheduled meeting',
        description:
          'You email or call an operations manager to formally request a scheduled meeting and discuss procedures.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Open professionally',
            sentenceGroups: [
              {
                heading: 'Professional opening',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Good afternoon, I’m writing to request a meeting',
                    order: 1,
                  },
                  {
                    content: 'I’d like to schedule a formal appointment',
                    order: 2,
                  },
                  {
                    content: 'I’m contacting you regarding a meeting request',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Clearly state purpose',
            sentenceGroups: [
              {
                heading: 'Stating purpose',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'The purpose of the meeting is ___',
                    order: 1,
                  },
                  {
                    content: 'I would like to discuss ___',
                    order: 2,
                  },
                  {
                    content: 'This meeting relates to ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask about process and timeline',
            sentenceGroups: [
              {
                heading: 'Asking process',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you advise on the procedure?',
                    order: 1,
                  },
                  {
                    content: 'What is the expected timeline?',
                    order: 2,
                  },
                  {
                    content: 'Please let me know the next steps',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Thomas',
          age: '35-55',
          role: 'Operations manager',
          personalities: [
            {
              trait: 'Professional',
              value: 95,
            },
            {
              trait: 'Structured',
              value: 90,
            },
            {
              trait: 'Respectful',
              value: 85,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Problems & Requests',
    tag: 'New',
    roleplays: [
      {
        name: 'Asking for help finding an item',
        description:
          'You are inside a small convenience store near your apartment in the evening. You are holding a shopping basket but cannot find the item you need, so you walk up to the store assistant near the shelves to ask for help.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Get attention politely',
            sentenceGroups: [
              {
                heading: 'Getting attention',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Excuse me',
                    order: 1,
                  },
                  {
                    content: 'Hi',
                    order: 2,
                  },
                  {
                    content: 'Sorry to bother you',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say what you are looking for',
            sentenceGroups: [
              {
                heading: 'Saying need',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’m looking for ___',
                    order: 1,
                  },
                  {
                    content: 'I can’t find ___',
                    order: 2,
                  },
                  {
                    content: 'Do you sell ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond politely',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, thank you',
                    order: 1,
                  },
                  {
                    content: 'That’s helpful',
                    order: 2,
                  },
                  {
                    content: 'Thanks a lot',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Lily',
          age: '20-30',
          role: 'Store assistant',
          personalities: [
            {
              trait: 'Warm',
              value: 92,
            },
            {
              trait: 'Approachable',
              value: 88,
            },
            {
              trait: 'Patient',
              value: 75,
            },
          ],
        },
      },
      {
        name: 'Telling a simple problem at home',
        description:
          'You are at home in the evening talking with a family member in the living room. Something small is broken in your room, and you explain the problem to ask for help.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe the problem',
            sentenceGroups: [
              {
                heading: 'Describing problem',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'This doesn’t work',
                    order: 1,
                  },
                  {
                    content: 'Something is broken',
                    order: 2,
                  },
                  {
                    content: 'There’s a problem here',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for help',
            sentenceGroups: [
              {
                heading: 'Asking for help',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Can you help me?',
                    order: 1,
                  },
                  {
                    content: 'Could you check this?',
                    order: 2,
                  },
                  {
                    content: 'Can you take a look?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'React positively',
            sentenceGroups: [
              {
                heading: 'Reacting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Okay, thanks',
                    order: 1,
                  },
                  {
                    content: 'That helps',
                    order: 2,
                  },
                  {
                    content: 'I appreciate it',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Ben',
          age: '18-40',
          role: 'Family member',
          personalities: [
            {
              trait: 'Supportive',
              value: 90,
            },
            {
              trait: 'Calm',
              value: 80,
            },
            {
              trait: 'Reassuring',
              value: 85,
            },
          ],
        },
      },
      {
        name: 'Returning a defective product',
        description:
          'You return to a clothing store in a shopping mall the day after your purchase. At the service counter, you explain calmly to the staff that the item has a defect and ask for a solution.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain the problem',
            sentenceGroups: [
              {
                heading: 'Explaining problem',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I bought this yesterday, but ___',
                    order: 1,
                  },
                  {
                    content: 'There seems to be an issue',
                    order: 2,
                  },
                  {
                    content: 'This item is defective',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'State your request',
            sentenceGroups: [
              {
                heading: 'Stating request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to exchange it',
                    order: 1,
                  },
                  {
                    content: 'I’d prefer a refund',
                    order: 2,
                  },
                  {
                    content: 'Could I get a replacement?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond calmly',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'That’s acceptable',
                    order: 1,
                  },
                  {
                    content: 'I understand',
                    order: 2,
                  },
                  {
                    content: 'Thank you for explaining',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Hannah',
          age: '25-40',
          role: 'Customer service staff',
          personalities: [
            {
              trait: 'Professional',
              value: 88,
            },
            {
              trait: 'Attentive',
              value: 82,
            },
            {
              trait: 'Composed',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Requesting technical support at work',
        description:
          'You are working at your desk in the office when your computer stops responding. You contact the IT support staff and explain the issue so they can assist you.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Describe the technical issue',
            sentenceGroups: [
              {
                heading: 'Describing issue',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My computer froze',
                    order: 1,
                  },
                  {
                    content: 'The system isn’t responding',
                    order: 2,
                  },
                  {
                    content: 'I can’t access this file',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Ask for assistance',
            sentenceGroups: [
              {
                heading: 'Asking for help',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you assist me?',
                    order: 1,
                  },
                  {
                    content: 'I need technical support',
                    order: 2,
                  },
                  {
                    content: 'Can you help me with this?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Confirm next steps',
            sentenceGroups: [
              {
                heading: 'Confirming',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What should I do next?',
                    order: 1,
                  },
                  {
                    content: 'Is that clear?',
                    order: 2,
                  },
                  {
                    content: 'Thank you',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Kevin',
          age: '28-45',
          role: 'IT support staff',
          personalities: [
            {
              trait: 'Analytical',
              value: 85,
            },
            {
              trait: 'Focused',
              value: 80,
            },
            {
              trait: 'Solution-oriented',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Complaining about a wrong order',
        description:
          'You are standing at the café counter with your drink. After noticing the order is incorrect, you politely explain the mistake to the staff and ask for it to be fixed.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Point out the mistake politely',
            sentenceGroups: [
              {
                heading: 'Pointing out mistake',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I think there might be a mistake',
                    order: 1,
                  },
                  {
                    content: 'Sorry, this isn’t what I ordered',
                    order: 2,
                  },
                  {
                    content: 'There seems to be an issue',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Clarify your order',
            sentenceGroups: [
              {
                heading: 'Clarifying order',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I ordered ___',
                    order: 1,
                  },
                  {
                    content: 'I asked for ___',
                    order: 2,
                  },
                  {
                    content: 'My order was ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask for a solution',
            sentenceGroups: [
              {
                heading: 'Asking solution',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could you change it?',
                    order: 1,
                  },
                  {
                    content: 'Can it be remade?',
                    order: 2,
                  },
                  {
                    content: 'Is that possible?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Laura',
          age: '22-35',
          role: 'Café staff',
          personalities: [
            {
              trait: 'Polite',
              value: 80,
            },
            {
              trait: 'Customer-focused',
              value: 90,
            },
            {
              trait: 'Diplomatic',
              value: 85,
            },
          ],
        },
      },
      {
        name: 'Asking for a deadline extension',
        description:
          'You stay after class to speak privately with your lecturer. You explain your situation and ask for extra time to submit an assignment.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Explain your situation',
            sentenceGroups: [
              {
                heading: 'Explaining situation',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’ve been facing some difficulties',
                    order: 1,
                  },
                  {
                    content: 'I’m struggling to finish on time',
                    order: 2,
                  },
                  {
                    content: 'I had some unexpected issues',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Make the request',
            sentenceGroups: [
              {
                heading: 'Making request',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Could I request an extension?',
                    order: 1,
                  },
                  {
                    content: 'May I have more time?',
                    order: 2,
                  },
                  {
                    content: 'Is an extension possible?',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Accept the decision',
            sentenceGroups: [
              {
                heading: 'Accepting decision',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I understand',
                    order: 1,
                  },
                  {
                    content: 'Thank you for considering',
                    order: 2,
                  },
                  {
                    content: 'I appreciate your time',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. David',
          age: '35-55',
          role: 'Lecturer',
          personalities: [
            {
              trait: 'Understanding',
              value: 90,
            },
            {
              trait: 'Fair-minded',
              value: 85,
            },
            {
              trait: 'Serious',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Discussing a project issue',
        description:
          'You invite a teammate to a quiet meeting room at work to discuss a problem that is slowing down your shared project and find a solution together.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Introduce the issue',
            sentenceGroups: [
              {
                heading: 'Introducing issue',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to discuss an issue',
                    order: 1,
                  },
                  {
                    content: 'There’s something affecting our work',
                    order: 2,
                  },
                  {
                    content: 'I want to talk about a concern',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Explain its impact',
            sentenceGroups: [
              {
                heading: 'Explaining impact',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It’s slowing our progress',
                    order: 1,
                  },
                  {
                    content: 'It’s affecting the timeline',
                    order: 2,
                  },
                  {
                    content: 'It’s causing confusion',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Suggest a solution',
            sentenceGroups: [
              {
                heading: 'Suggesting solution',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I suggest we ___',
                    order: 1,
                  },
                  {
                    content: 'Maybe we could ___',
                    order: 2,
                  },
                  {
                    content: 'What if we try ___?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Sophia',
          age: '25-40',
          role: 'Teammate',
          personalities: [
            {
              trait: 'Collaborative',
              value: 90,
            },
            {
              trait: 'Honest',
              value: 85,
            },
            {
              trait: 'Constructive',
              value: 88,
            },
          ],
        },
      },
      {
        name: 'Raising a formal workplace concern',
        description:
          'You schedule a formal meeting in your manager’s office to raise a recurring issue that affects team performance, workflow efficiency, and long-term results.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Raise the concern professionally',
            sentenceGroups: [
              {
                heading: 'Raising concern',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I’d like to raise a concern',
                    order: 1,
                  },
                  {
                    content: 'I want to address an ongoing issue',
                    order: 2,
                  },
                  {
                    content: 'There’s a matter I’d like to discuss',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Explain the broader impact',
            sentenceGroups: [
              {
                heading: 'Explaining impact',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It affects team productivity',
                    order: 1,
                  },
                  {
                    content: 'It has long-term consequences',
                    order: 2,
                  },
                  {
                    content: 'It impacts overall performance',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Propose concrete improvements',
            sentenceGroups: [
              {
                heading: 'Proposing improvements',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I recommend that we ___',
                    order: 1,
                  },
                  {
                    content: 'One improvement could be ___',
                    order: 2,
                  },
                  {
                    content: 'I suggest implementing ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Oliver',
          age: '40-55',
          role: 'Department manager',
          personalities: [
            {
              trait: 'Strategic',
              value: 92,
            },
            {
              trait: 'Composed',
              value: 90,
            },
            {
              trait: 'Decision-driven',
              value: 88,
            },
          ],
        },
      },
    ],
  },
  {
    name: 'Opinions & Reactions',
    tag: 'New',
    roleplays: [
      {
        name: 'Sharing a simple opinion',
        description:
          'You are sitting with a friend at a café after school. Your friend shows you a photo or tells you about something new, and you give a simple opinion.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Show interest',
            sentenceGroups: [
              {
                heading: 'Showing interest',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Oh, really?',
                    order: 1,
                  },
                  {
                    content: 'I see',
                    order: 2,
                  },
                  {
                    content: 'That’s interesting',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Give a simple opinion',
            sentenceGroups: [
              {
                heading: 'Giving opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I like it',
                    order: 1,
                  },
                  {
                    content: 'It’s nice',
                    order: 2,
                  },
                  {
                    content: 'It looks good',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'React politely',
            sentenceGroups: [
              {
                heading: 'Reacting politely',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Really?',
                    order: 1,
                  },
                  {
                    content: 'That sounds good',
                    order: 2,
                  },
                  {
                    content: 'Nice!',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Anna',
          age: '18-30',
          role: 'Friend',
          personalities: [
            {
              trait: 'Friendly',
              value: 90,
            },
            {
              trait: 'Expressive',
              value: 85,
            },
            {
              trait: 'Positive-minded',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Reacting to a class topic',
        description:
          'You are in a classroom before the lesson starts. A classmate talks about today’s topic, and you react with a basic opinion.',
        levelId: 1,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Acknowledge the topic',
            sentenceGroups: [
              {
                heading: 'Acknowledging',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Oh, okay',
                    order: 1,
                  },
                  {
                    content: 'I know that',
                    order: 2,
                  },
                  {
                    content: 'I heard about it',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Say if you like or dislike it',
            sentenceGroups: [
              {
                heading: 'Giving opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I like this topic',
                    order: 1,
                  },
                  {
                    content: 'It’s interesting',
                    order: 2,
                  },
                  {
                    content: 'I don’t really like it',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond to the classmate',
            sentenceGroups: [
              {
                heading: 'Responding',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Yeah, me too',
                    order: 1,
                  },
                  {
                    content: 'I agree',
                    order: 2,
                  },
                  {
                    content: 'Maybe',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Leo',
          age: '18-25',
          role: 'Classmate',
          personalities: [
            {
              trait: 'Casual',
              value: 85,
            },
            {
              trait: 'Open',
              value: 80,
            },
            {
              trait: 'Friendly',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Giving an opinion at work',
        description:
          'You are talking with a colleague in the office pantry during a break. You share your opinion about a small work-related change or idea.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Introduce your opinion',
            sentenceGroups: [
              {
                heading: 'Introducing opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I think that ___',
                    order: 1,
                  },
                  {
                    content: 'In my opinion, ___',
                    order: 2,
                  },
                  {
                    content: 'I feel that ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Explain briefly',
            sentenceGroups: [
              {
                heading: 'Explaining',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Because it helps ___',
                    order: 1,
                  },
                  {
                    content: 'It makes things easier',
                    order: 2,
                  },
                  {
                    content: 'It saves time',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Ask for the other person’s view',
            sentenceGroups: [
              {
                heading: 'Asking back',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'What do you think?',
                    order: 1,
                  },
                  {
                    content: 'Do you agree?',
                    order: 2,
                  },
                  {
                    content: 'How about you?',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Clara',
          age: '22-35',
          role: 'Colleague',
          personalities: [
            {
              trait: 'Thoughtful',
              value: 85,
            },
            {
              trait: 'Polite',
              value: 90,
            },
            {
              trait: 'Calm',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Reacting to a suggestion',
        description:
          'You are in a small team discussion at work. A teammate suggests an idea, and you react by agreeing or disagreeing politely.',
        levelId: 2,
        scenarioTag: 'New',
        isPremium: false,
        tasks: [
          {
            taskOrder: 1,
            content: 'Acknowledge the idea',
            sentenceGroups: [
              {
                heading: 'Acknowledging',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I see your point',
                    order: 1,
                  },
                  {
                    content: 'That’s a good idea',
                    order: 2,
                  },
                  {
                    content: 'I understand',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Agree or disagree politely',
            sentenceGroups: [
              {
                heading: 'Agreeing / disagreeing',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I agree with you',
                    order: 1,
                  },
                  {
                    content: 'I’m not sure about that',
                    order: 2,
                  },
                  {
                    content: 'I see it differently',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Add a short comment',
            sentenceGroups: [
              {
                heading: 'Adding comment',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'It could work',
                    order: 1,
                  },
                  {
                    content: 'We might need to adjust it',
                    order: 2,
                  },
                  {
                    content: 'It sounds reasonable',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Kevin',
          age: '25-40',
          role: 'Teammate',
          personalities: [
            {
              trait: 'Respectful',
              value: 88,
            },
            {
              trait: 'Clear-thinking',
              value: 82,
            },
            {
              trait: 'Cooperative',
              value: 90,
            },
          ],
        },
      },
      {
        name: 'Expressing an opinion in a discussion',
        description:
          'You are attending a workshop and join a group discussion. After listening to others, you share your opinion and react to another participant’s view.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'State your opinion clearly',
            sentenceGroups: [
              {
                heading: 'Stating opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I believe that ___',
                    order: 1,
                  },
                  {
                    content: 'From my perspective, ___',
                    order: 2,
                  },
                  {
                    content: 'I think ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Give a reason',
            sentenceGroups: [
              {
                heading: 'Giving reason',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Because it helps ___',
                    order: 1,
                  },
                  {
                    content: 'It’s important since ___',
                    order: 2,
                  },
                  {
                    content: 'It works well for ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'React to another opinion',
            sentenceGroups: [
              {
                heading: 'Reacting',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I agree with that',
                    order: 1,
                  },
                  {
                    content: 'That’s a good point',
                    order: 2,
                  },
                  {
                    content: 'I see what you mean',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Sophia',
          age: '23-40',
          role: 'Workshop participant',
          personalities: [
            {
              trait: 'Curious',
              value: 85,
            },
            {
              trait: 'Reflective',
              value: 90,
            },
            {
              trait: 'Open-minded',
              value: 80,
            },
          ],
        },
      },
      {
        name: 'Disagreeing politely at work',
        description:
          'You are in a meeting room with colleagues discussing a plan. You don’t fully agree with one idea and want to express a different opinion respectfully.',
        levelId: 3,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Show respect',
            sentenceGroups: [
              {
                heading: 'Showing respect',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I understand your point',
                    order: 1,
                  },
                  {
                    content: 'That makes sense',
                    order: 2,
                  },
                  {
                    content: 'I see why you think so',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Express disagreement',
            sentenceGroups: [
              {
                heading: 'Disagreeing',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'However, I think ___',
                    order: 1,
                  },
                  {
                    content: 'I’m not completely convinced',
                    order: 2,
                  },
                  {
                    content: 'I see it a bit differently',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Suggest an alternative',
            sentenceGroups: [
              {
                heading: 'Suggesting alternative',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Maybe we could ___',
                    order: 1,
                  },
                  {
                    content: 'What if we try ___',
                    order: 2,
                  },
                  {
                    content: 'Another option might be ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Daniel',
          age: '28-45',
          role: 'Colleague',
          personalities: [
            {
              trait: 'Balanced',
              value: 85,
            },
            {
              trait: 'Analytical',
              value: 90,
            },
            {
              trait: 'Respectful',
              value: 82,
            },
          ],
        },
      },
      {
        name: 'Reacting to feedback',
        description:
          'You are having a feedback session with a teammate after completing part of a project. You react thoughtfully to feedback and share your own view.',
        levelId: 4,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'Acknowledge the feedback',
            sentenceGroups: [
              {
                heading: 'Acknowledging feedback',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Thank you for the feedback',
                    order: 1,
                  },
                  {
                    content: 'I appreciate your input',
                    order: 2,
                  },
                  {
                    content: 'That’s helpful',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Share your reaction',
            sentenceGroups: [
              {
                heading: 'Sharing reaction',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I agree with some points',
                    order: 1,
                  },
                  {
                    content: 'I see where you’re coming from',
                    order: 2,
                  },
                  {
                    content: 'I had a different intention',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Explain your viewpoint',
            sentenceGroups: [
              {
                heading: 'Explaining viewpoint',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'My idea was to ___',
                    order: 1,
                  },
                  {
                    content: 'I was aiming for ___',
                    order: 2,
                  },
                  {
                    content: 'From my side, ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Ms. Laura',
          age: '25-40',
          role: 'Project teammate',
          personalities: [
            {
              trait: 'Assertive',
              value: 85,
            },
            {
              trait: 'Constructive',
              value: 90,
            },
            {
              trait: 'Collaborative',
              value: 83,
            },
          ],
        },
      },
      {
        name: 'Expressing a strong professional opinion',
        description:
          'You are leading a formal meeting with senior team members. You clearly express your professional opinion on an important decision and respond to differing reactions.',
        levelId: 5,
        scenarioTag: 'New',
        isPremium: true,
        tasks: [
          {
            taskOrder: 1,
            content: 'State a clear opinion',
            sentenceGroups: [
              {
                heading: 'Stating opinion',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I strongly believe that ___',
                    order: 1,
                  },
                  {
                    content: 'My position is that ___',
                    order: 2,
                  },
                  {
                    content: 'From a strategic standpoint, ___',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 2,
            content: 'Justify your position',
            sentenceGroups: [
              {
                heading: 'Justifying',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'Based on our data, ___',
                    order: 1,
                  },
                  {
                    content: 'This approach allows us to ___',
                    order: 2,
                  },
                  {
                    content: 'It aligns with our goals',
                    order: 3,
                  },
                ],
              },
            ],
          },
          {
            taskOrder: 3,
            content: 'Respond to opposing views',
            sentenceGroups: [
              {
                heading: 'Responding to opposition',
                groupOrder: 1,
                sentences: [
                  {
                    content: 'I understand the concern',
                    order: 1,
                  },
                  {
                    content: 'That’s a valid point',
                    order: 2,
                  },
                  {
                    content: 'Let’s consider both perspectives',
                    order: 3,
                  },
                ],
              },
            ],
          },
        ],
        character: {
          name: 'Mr. Oliver',
          age: '40-55',
          role: 'Team leader',
          personalities: [
            {
              trait: 'Strategic',
              value: 92,
            },
            {
              trait: 'Confident',
              value: 90,
            },
            {
              trait: 'Diplomatic',
              value: 82,
            },
          ],
        },
      },
    ],
  },
];
