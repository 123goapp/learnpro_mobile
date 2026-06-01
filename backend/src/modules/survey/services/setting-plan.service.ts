import { Injectable } from '@nestjs/common';
import { mapLevelToDescription } from '@share/utils/mapping-level.utils';
import { Level } from 'src/common/enums/level.enum';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PlanCard {
  title: string;
  subtitle: string;
}

export interface HandlePlanParams {
  countryCode: string;
  tutorName: string;
  survey: {
    achievement: string[];
    timePractice: string;
    progress: string;
  };
  profile: {
    name: string;
    level: Level;
  };
}

// ─── Translation map (từ CSV) ─────────────────────────────────────────────────
// Key   : language code khớp với CountryCode enum
// Value : 5 cards, mỗi card gồm [line1, line2]

const TRANSLATIONS: Record<string, [string, string][]> = {
  en: [
    [
      'Just {10 minutes} a day — speak English confidently at {Goal 1} & {Goal 2}',
      "{Tutor Name}'s commitment · Built around your personal path",
    ],
    [
      '{Tutor name} is your AI Tutor — knows your weak points & adapts every lesson to you',
      'Not a group class · Made only for {User name}',
    ],
    [
      'Goals: {Goal 1} & {Goal 2} — {Tutor name} focuses on the real-life contexts that matter most',
      'Personalised for {User name}',
    ],
    [
      '{Tutor name} corrects your pronunciation instantly — like a private teacher, 24/7',
      'Real-time AI · Non-judgmental · Always patient',
    ],
    [
      "After {6 months}, you'll speak English as naturally as everyday conversation",
      'Based on 10,000+ learners who reached {Level}',
    ],
  ],
  es: [
    [
      'Solo {10 minutes} al día — habla inglés con confianza en {Goal 1} y {Goal 2}',
      'El compromiso de {Tutor Name} · Diseñado alrededor de tu camino personal',
    ],
    [
      '{Tutor name} es tu tutor de IA — conoce tus puntos débiles y adapta cada lección a ti',
      'No es una clase grupal · Hecha solo para {User name}',
    ],
    [
      'Objetivos: {Goal 1} y {Goal 2} — {Tutor name} se enfoca en los contextos de la vida real que más importan',
      'Personalizado para {User name}',
    ],
    [
      '{Tutor name} corrige tu pronunciación al instante — como un profesor particular, 24/7',
      'IA en tiempo real · Sin juicios · Siempre paciente',
    ],
    [
      'Después de {6 months}, hablarás inglés con la misma naturalidad que en una conversación cotidiana',
      'Basado en más de 10,000+ estudiantes que alcanzaron el {Level}',
    ],
  ],
  fr: [
    [
      'Seulement {10 minutes} par jour — parlez anglais avec assurance en {Goal 1} & {Goal 2}',
      "L'engagement de {Tutor Name} · Construit autour de votre parcours personnel",
    ],
    [
      '{Tutor name} est votre tuteur IA — connaît vos points faibles & adapte chaque leçon à vous',
      'Pas un cours collectif · Conçu uniquement pour {User name}',
    ],
    [
      'Objectifs : {Goal 1} & {Goal 2} — {Tutor name} se concentre sur les situations réelles qui comptent le plus',
      'Personnalisé pour {User name}',
    ],
    [
      '{Tutor name} corrige votre prononciation instantanément — comme un professeur particulier, 24/7',
      'IA en temps réel · Sans jugement · Toujours patient',
    ],
    [
      "Après {6 months}, vous parlerez anglais aussi naturellement qu'une conversation quotidienne",
      'Basé sur 10,000+ apprenants ayant atteint le {Level}',
    ],
  ],
  de: [
    [
      'Nur {10 minutes} am Tag — sprich selbstbewusst Englisch bei {Goal 1} & {Goal 2}',
      '{Tutor Name}s Versprechen · Auf deinen persönlichen Weg zugeschnitten',
    ],
    [
      '{Tutor name} ist dein KI-Tutor — kennt deine Schwächen & passt jede Lektion an dich an',
      'Kein Gruppenunterricht · Nur für {User name} gemacht',
    ],
    [
      'Ziele: {Goal 1} & {Goal 2} — {Tutor name} konzentriert sich auf die Alltagssituationen, die wirklich zählen',
      'Personalisiert für {User name}',
    ],
    [
      '{Tutor name} korrigiert deine Aussprache sofort — wie ein Privatlehrer, 24/7',
      'KI in Echtzeit · Ohne Urteil · Immer geduldig',
    ],
    [
      'Nach {6 months} wirst du Englisch so natürlich sprechen wie im alltäglichen Gespräch',
      'Basierend auf 10,000+ Lernenden, die {Level} erreicht haben',
    ],
  ],
  pt: [
    [
      'Apenas {10 minutes} por dia — fale inglês com confiança em {Goal 1} e {Goal 2}',
      'O compromisso da {Tutor Name} · Construído em torno do seu caminho pessoal',
    ],
    [
      '{Tutor name} é o seu Tutor de IA — conhece os seus pontos fracos e adapta cada aula a você',
      'Não é uma aula em grupo · Feito apenas para {User name}',
    ],
    [
      'Objetivos: {Goal 1} e {Goal 2} — {Tutor name} foca nos contextos do dia a dia que mais importam',
      'Personalizado para {User name}',
    ],
    [
      '{Tutor name} corrige a sua pronúncia instantaneamente — como um professor particular, 24/7',
      'IA em tempo real · Sem julgamentos · Sempre paciente',
    ],
    [
      'Após {6 months}, você vai falar inglês tão naturalmente quanto numa conversa do dia a dia',
      'Baseado em 10,000+ alunos que alcançaram o {Level}',
    ],
  ],
  nl: [
    [
      'Slechts {10 minutes} per dag — spreek zelfverzekerd Engels op {Goal 1} & {Goal 2}',
      "{Tutor Name}'s belofte · Gebouwd rond jouw persoonlijke pad",
    ],
    [
      '{Tutor name} is jouw AI-tutor — kent jouw zwakke punten & past elke les op jou aan',
      'Geen groepsles · Alleen gemaakt voor {User name}',
    ],
    [
      'Doelen: {Goal 1} & {Goal 2} — {Tutor name} richt zich op de praktijksituaties die er het meest toe doen',
      'Gepersonaliseerd voor {User name}',
    ],
    [
      '{Tutor name} corrigeert je uitspraak direct — als een privéleraar, 24/7',
      'Realtime AI · Zonder oordeel · Altijd geduldig',
    ],
    [
      'Na {6 months} spreek je Engels zo natuurlijk als een gewoon gesprek',
      'Gebaseerd op 10,000+ leerders die {Level} hebben bereikt',
    ],
  ],
  'zh-Hans': [
    [
      '每天只需 {10 minutes}——在 {Goal 1} 和 {Goal 2} 场景中自信开口说英语',
      '{Tutor Name} 的承诺 · 围绕你的专属学习路径打造',
    ],
    [
      '{Tutor name} 是你的 AI 口语教练——了解你的薄弱点，每节课都为你量身定制',
      '非集体课程 · 专为 {User name} 打造',
    ],
    [
      '目标：{Goal 1} 和 {Goal 2}——{Tutor name} 专注于最贴近真实生活的场景',
      '为 {User name} 个性化定制',
    ],
    ['{Tutor name} 即时纠正你的发音——如同私人教师，24/7 全天候陪伴', '实时 AI · 零评判 · 始终耐心'],
    [
      '{6 months} 后，你将像日常对话一样自然地说英语',
      '基于 10,000+ 名成功达到 {Level} 水平的学习者',
    ],
  ],
  ja: [
    [
      '1日たった{10 minutes}で — {Goal 1}と{Goal 2}で自信を持って英語を話せるように',
      '{Tutor Name}の約束 · あなただけの学習パスに合わせて',
    ],
    [
      '{Tutor name}はあなたのAIチューター — 弱点を把握し、毎回のレッスンをあなたに合わせて調整します',
      '{User name}だけのために作られています',
    ],
    [
      '目標：{Goal 1}と{Goal 2} — {Tutor name}は最も重要な実生活のシーンに集中します',
      '{User name}のためにパーソナライズされています',
    ],
    [
      '{Tutor name}はあなたの発音をその場で修正します — プライベートの先生のように、24/7',
      'リアルタイムAI · 批判なし · 常に忍耐強く',
    ],
    [
      '{6 months}後には、日常会話と同じくらい自然に英語を話せるようになります',
      '{Level}に到達した10,000+人の学習者のデータに基づいています',
    ],
  ],
  vi: [
    [
      'Chỉ {10 minutes} mỗi ngày — tự tin nói tiếng Anh tại {Goal 1} & {Goal 2}',
      'Cam kết của {Tutor Name} · Xây dựng theo lộ trình riêng của bạn',
    ],
    [
      '{Tutor name} là Gia sư AI của bạn — hiểu điểm yếu của bạn & điều chỉnh từng bài học phù hợp với bạn',
      'Không phải lớp học nhóm · Chỉ dành riêng cho {User name}',
    ],
    [
      'Mục tiêu: {Goal 1} & {Goal 2} — {Tutor name} tập trung vào các tình huống thực tế quan trọng nhất',
      'Được cá nhân hóa cho {User name}',
    ],
    [
      '{Tutor name} sửa phát âm của bạn ngay lập tức — như một gia sư riêng, 24/7',
      'AI thời gian thực · Không phán xét · Luôn kiên nhẫn',
    ],
    [
      'Sau {6 months}, bạn sẽ nói tiếng Anh tự nhiên như trong cuộc trò chuyện hằng ngày',
      'Dựa trên 10,000+ học viên đã đạt trình độ {Level}',
    ],
  ],
  ar: [
    [
      'فقط {10 minutes} يومياً — تحدث الإنجليزية بثقة في {Goal 1} و{Goal 2}',
      'التزام {Tutor Name} · مبني حول مسارك الشخصي',
    ],
    [
      '{Tutor name} هو مدرسك الذكي — يعرف نقاط ضعفك ويكيّف كل درس لك',
      'ليس صفاً جماعياً · مصمم فقط لـ {User name}',
    ],
    [
      'الأهداف: {Goal 1} و{Goal 2} — يركز {Tutor name} على السياقات الحياتية الأكثر أهمية',
      'مخصص لـ {User name}',
    ],
    [
      'يصحح {Tutor name} نطقك فوراً — كمدرس خاص، 24/7',
      'ذكاء اصطناعي فوري · بلا إحراج · صبور دائماً',
    ],
    [
      'بعد {6 months}، ستتحدث الإنجليزية بطبيعية كأنها لغتك اليومية',
      'مستناد إلى 10,000+ متعلم وصلوا إلى {Level}',
    ],
  ],
  th: [
    [
      'แค่วันละ {10 minutes} — พูดภาษาอังกฤษได้อย่างมั่นใจในสถานการณ์ {Goal 1} & {Goal 2}',
      'ความมุ่งมั่นของ {Tutor Name} · สร้างขึ้นตามเส้นทางของคุณโดยเฉพาะ',
    ],
    [
      '{Tutor name} คือครูสอนภาษา AI ของคุณ — รู้จุดอ่อนของคุณและปรับทุกบทเรียนให้เหมาะกับคุณ',
      'ไม่ใช่ห้องเรียนกลุ่ม · ออกแบบมาเพื่อ {User name} โดยเฉพาะ',
    ],
    [
      'เป้าหมาย: {Goal 1} & {Goal 2} — {Tutor name} เน้นบริบทในชีวิตจริงที่สำคัญที่สุด',
      'ปรับแต่งเฉพาะสำหรับ {User name}',
    ],
    [
      '{Tutor name} แก้ไขการออกเสียงของคุณทันที — เหมือนครูสอนพิเศษส่วนตัว 24/7',
      'AI แบบเรียลไทม์ · ไม่ตัดสิน · อดทนเสมอ',
    ],
    [
      'หลังจาก {6 months} คุณจะพูดภาษาอังกฤษได้อย่างเป็นธรรมชาติเหมือนบทสนทนาในชีวิตประจำวัน',
      'อ้างอิงจากผู้เรียนกว่า 10,000+ คนที่บรรลุระดับ {Level}',
    ],
  ],
  hi: [
    [
      'बस {10 minutes} रोज़ — {Goal 1} और {Goal 2} पर आत्मविश्वास के साथ अंग्रेज़ी बोलें',
      '{Tutor Name} की प्रतिबद्धता · आपकी व्यक्तिगत राह के अनुसार बनाया गया',
    ],
    [
      '{Tutor name} आपका AI ट्यूटर है — आपकी कमज़ोरियाँ जानता है और हर पाठ को आपके अनुसार ढालता है',
      'ग्रुप क्लास नहीं · सिर्फ {User name} के लिए बनाया गया',
    ],
    [
      'लक्ष्य: {Goal 1} और {Goal 2} — {Tutor name} उन असली परिस्थितियों पर ध्यान देता है जो सबसे ज़्यादा मायने रखती हैं',
      '{User name} के लिए व्यक्तिगत रूप से तैयार',
    ],
    [
      '{Tutor name} तुरंत आपका उच्चारण सुधारता है — एक निजी शिक्षक की तरह, 24/7',
      'रियल-टाइम AI · बिना किसी निर्णय के · हमेशा धैर्यवान',
    ],
    [
      '{6 months} बाद, आप अंग्रेज़ी उतनी ही स्वाभाविक रूप से बोलेंगे जैसे रोज़मर्रा की बातचीत',
      'उन 10,000+ सीखने वालों के अनुभव पर आधारित जिन्होंने {Level} हासिल किया',
    ],
  ],
  fil: [
    [
      'Samo {10 minutes} sa isang araw — magsalita ng Ingles nang may kumpiyansa sa {Goal 1} at {Goal 2}',
      'Pangako ng {Tutor Name} · Itinayo para sa iyong personal na landas',
    ],
    [
      'Ang {Tutor name} ay ang iyong AI Tutor — alam ang iyong mga kahinaan at iniaangkop ang bawat aralin para sa iyo',
      'Hindi isang group class · Ginawa lamang para kay {User name}',
    ],
    [
      'Mga Layunin: {Goal 1} at {Goal 2} — itinutuon ng {Tutor name} ang mga tunay na sitwasyon sa buhay na pinakamahalaga',
      'Pina-personalize para kay {User name}',
    ],
    [
      'Itinatama ng {Tutor name} ang iyong pagbigkas nang sabay-sabay — tulad ng isang pribadong guro, 24/7',
      'Real-time na AI · Walang paghatol · Laging mapagpasensya',
    ],
    [
      'Pagkatapos ng {6 months}, magsasalita ka ng Ingles nang natural tulad ng pang-araw-araw na pag-uusap',
      'Batay sa 10,000+ na mag-aaral na umabot sa {Level}',
    ],
  ],
  tr: [
    [
      'Günde sadece {10 minutes} — {Goal 1} & {Goal 2} ortamında özgüvenle İngilizce konuş',
      "{Tutor Name}'nın taahhüdü · Kişisel yolculuğun etrafında şekillendirildi",
    ],
    [
      '{Tutor name} senin yapay zeka öğretmenin — zayıf noktalarını biliyor ve her dersi sana göre uyarlıyor',
      'Grup dersi değil · Yalnızca {User name} için hazırlandı',
    ],
    [
      'Hedefler: {Goal 1} & {Goal 2} — {Tutor name} en önemli gerçek yaşam bağlamlarına odaklanıyor',
      '{User name} için kişiselleştirildi',
    ],
    [
      '{Tutor name} telaffuzunu anında düzeltiyor — özel bir öğretmen gibi, 24/7',
      'Gerçek zamanlı yapay zeka · Yargılamayan · Her zaman sabırlı',
    ],
    [
      '{6 months} sonra İngilizceyi günlük konuşma kadar doğal konuşuyor olacaksın',
      '{Level} seviyesine ulaşan 10,000+ öğrencinin deneyimine dayanmaktadır',
    ],
  ],
  pl: [
    [
      'Tylko {10 minutes} dziennie — mów pewnie po angielsku na poziomie {Goal 1} i {Goal 2}',
      'Zobowiązanie {Tutor Name} · Zbudowane wokół Twojej osobistej ścieżki',
    ],
    [
      '{Tutor name} to Twój korepetytor AI — zna Twoje słabe strony i dostosowuje każdą lekcję do Ciebie',
      'Nie zajęcia grupowe · Stworzone tylko dla {User name}',
    ],
    [
      'Cele: {Goal 1} i {Goal 2} — {Tutor name} skupia się na kontekstach z życia wziętych, które są najważniejsze',
      'Spersonalizowane dla {User name}',
    ],
    [
      '{Tutor name} natychmiast poprawia Twoją wymowę — jak prywatny nauczyciel, 24/7',
      'AI w czasie rzeczywistym · Bez oceniania · Zawsze cierpliwy',
    ],
    [
      'Po {6 months} będziesz mówić po angielsku tak naturalnie, jak w codziennej rozmowie',
      'Na podstawie 10,000+ uczących się, którzy osiągnęli poziom {Level}',
    ],
  ],
  he: [
    [
      'רק {10 minutes} ביום — דבר אנגלית בביטחון ב־{Goal 1} וב־{Goal 2}',
      'המחויבות של {Tutor Name} · בנוי סביב המסלול האישי שלך',
    ],
    [
      '{Tutor name} הוא המורה ה־AI שלך — מכיר את נקודות החולשה שלך ומתאים כל שיעור עבורך',
      'לא שיעור קבוצתי · נוצר רק עבור {User name}',
    ],
    [
      'מטרות: {Goal 1} ו־{Goal 2} — {Tutor name} מתמקד בהקשרים מהחיים האמיתיים שהכי חשובים לך',
      'מותאם אישית עבור {User name}',
    ],
    [
      '{Tutor name} מתקן את ההגייה שלך באופן מיידי — כמו מורה פרטי, 24/7',
      'AI בזמן אמת · ללא שיפוטיות · סבלני תמיד',
    ],
    [
      'אחרי {6 months}, תדבר אנגלית באותה טבעיות כמו שיחה יומיומית',
      'מבוסס על 10,000+ לומדים שהגיעו ל־{Level}',
    ],
  ],
  fi: [
    [
      'Vain {10 minutes} päivässä — puhu englantia itsevarmasti {Goal 1} & {Goal 2}',
      '{Tutor Name}n lupaus · Rakennettu henkilökohtaisen polkusi ympärille',
    ],
    [
      '{Tutor name} on tekoälyopettajasi — tuntee heikkoutesi ja mukauttaa jokaisen tunnin sinulle',
      'Ei ryhmätunti · Tehty vain {User name}lle',
    ],
    [
      'Tavoitteet: {Goal 1} & {Goal 2} — {Tutor name} keskittyy tärkeimpiin arkielämän tilanteisiin',
      'Henkilökohtaisesti suunniteltu {User name}lle',
    ],
    [
      '{Tutor name} korjaa ääntämisesi välittömästi — kuin yksityisopettaja, 24/7',
      'Reaaliaikainen tekoäly · Tuomitsematon · Aina kärsivällinen',
    ],
    [
      '{6 months} jälkeen puhut englantia yhtä luontevasti kuin arkikeskustelussa',
      'Perustuu yli 10,000+ oppijaan, jotka saavuttivat tason {Level}',
    ],
  ],
  sv: [
    [
      'Bara {10 minutes} om dagen — tala engelska med självförtroende på {Goal 1} & {Goal 2}',
      '{Tutor Name}s löfte · Byggt kring din personliga väg',
    ],
    [
      '{Tutor name} är din AI-lärare — känner till dina svagheter och anpassar varje lektion efter dig',
      'Ingen gruppklass · Skapad enbart för {User name}',
    ],
    [
      'Mål: {Goal 1} & {Goal 2} — {Tutor name} fokuserar på de verkliga sammanhang som betyder mest',
      'Personaliserad för {User name}',
    ],
    [
      '{Tutor name} korrigerar din uttal omedelbart — som en privatlärare, 24/7',
      'AI i realtid · Utan fördomar · Alltid tålmodig',
    ],
    [
      'Efter {6 months} kommer du att tala engelska lika naturligt som i vardagliga samtal',
      'Baserat på 10,000+ elever som nådde {Level}',
    ],
  ],
  no: [
    [
      'Bare {10 minutes} om dagen — snakk engelsk trygt på {Goal 1} & {Goal 2}',
      '{Tutor Name}s løfte · Bygget rundt din personlige vei',
    ],
    [
      '{Tutor name} er din AI-lærer — kjenner dine svake punkter og tilpasser hver leksjon til deg',
      'Ikke en gruppeklasse · Laget kun for {User name}',
    ],
    [
      'Mål: {Goal 1} & {Goal 2} — {Tutor name} fokuserer på de hverdagssituasjonene som betyr mest',
      'Tilpasset for {User name}',
    ],
    [
      '{Tutor name} korrigerer uttalen din umiddelbart — som en privatlærer, 24/7',
      'Kunstig intelligens i sanntid · Ikke-dømmende · Alltid tålmodig',
    ],
    [
      'Etter {6 months} vil du snakke engelsk like naturlig som i en vanlig samtale',
      'Basert på 10,000+ elever som nådde {Level}',
    ],
  ],
  zu: [
    [
      'Amaminithi angama-{10 minutes} kuphela ngosuku — khuluma isiNgisi ngokuqiniseka ku-{Goal 1} no-{Goal 2}',
      'Isithembiso sika-{Tutor Name} · Yakhelwe indlela yakho siqu',
    ],
    [
      '{Tutor name} ungumfundisi wakho we-AI — wazi izinto obuthaka kuzo futhi ulungisa isifundo ngasinye ngokufanele wena',
      'Hayi isigaba samaqembu · Yenziwe kuphela ngo-{User name}',
    ],
    [
      'Izinhloso: {Goal 1} no-{Goal 2} — u-{Tutor name} ugxila ezimweni zokuphila kwangempela ezibaluleke kakhulu',
      'Yenzelwe {User name} ngqo',
    ],
    [
      'U-{Tutor name} uqondisa ukuphimisa kwakho ngokushesha — njengothisha wangasese, 24/7',
      'I-AI yesikhathi sangempela · Engenakuhluleka · Ibekezela njalo',
    ],
    [
      'Ngemva kuka-{6 months}, uzokhuluma isiNgisi ngokwemvelo njengengxoxo yansuku zonke',
      'Kusekelwe kubafundi abangaphezu kwa-10,000+ abafika ku-{Level}',
    ],
  ],
  so: [
    [
      'Kaliya {10 minutes} maalintiiba — ku hadal Ingiriisi si kalsooni leh {Goal 1} & {Goal 2}',
      'Ballanqaadka {Tutor Name} · Ku dhisan jidkaaga shakhsiga ah',
    ],
    [
      '{Tutor name} waa Bare AI-gaaga — wuxuu garanayaa nuglaantaada & wuu ku habeeynayaa cashar kasta',
      'Ma ahan fasal koox · Kaliya loogu sameeyay {User name}',
    ],
    [
      'Yoolalka: {Goal 1} & {Goal 2} — {Tutor name} wuxuu diiradda saaraa xaaladaha nolosha ee ugu muhiimsan',
      'Loogu shakhsiyeeyay {User name}',
    ],
    [
      '{Tutor name} isla markiiba wuxuu saxayaa ku hadlashaddaada — sida macallin gaar ah, 24/7',
      'AI wakhtiga dhabta ah · Aan xukun lahayn · Had iyo jeer dulqaad leh',
    ],
    [
      'Ka dib {6 months}, waxaad ku hadli doontaa Ingiriisi si dabiici ah sida wada-hadalka maalinlaha ah',
      'Ku salaysan 10,000+ baranayaal gaaray {Level}',
    ],
  ],

  // ── Swahili ──────────────────────────────────────────────────────────────────
  sw: [
    [
      'Dakika {10 minutes} tu kwa siku — ongea Kiingereza kwa ujasiri katika {Goal 1} & {Goal 2}',
      'Ahadi ya {Tutor Name} · Imejengwa kuzunguka njia yako ya kibinafsi',
    ],
    [
      '{Tutor name} ni Mwalimu wako wa AI — anajua maeneo yako dhaifu na anabadilisha kila somo kukufaa',
      'Si darasa la kikundi · Imetengenezwa kwa {User name} peke yake',
    ],
    [
      'Malengo: {Goal 1} & {Goal 2} — {Tutor name} anazingatia mazingira ya maisha halisi yanayokuhusu zaidi',
      'Imobinafsishwa kwa {User name}',
    ],
    [
      '{Tutor name} anasahihisha matamshi yako mara moja — kama mwalimu wa kibinafsi, 24/7',
      'AI ya wakati halisi · Bila hukumu · Mvumilivu daima',
    ],
    [
      'Baada ya {6 months}, utaongea Kiingereza kwa urahisi kama mazungumzo ya kila siku',
      'Kulingana na wanafunzi 10,000+ waliofika {Level}',
    ],
  ],

  // ── Languages whose CSV rows currently contain English text (no translation yet) ──
  // Kept as separate keys so they resolve directly without hitting the fallback,
  // and can be swapped for real translations when available.

  it: [
    [
      'Solo {10 minutes} al giorno — parla inglese con sicurezza in {Goal 1} e {Goal 2}',
      "L'impegno di {Tutor Name} · Costruito intorno al tuo percorso personale",
    ],
    [
      '{Tutor name} è il tuo tutor AI — conosce i tuoi punti deboli e adatta ogni lezione a te',
      'Non è una lezione di gruppo · Pensata solo per {User name}',
    ],
    [
      'Obiettivi: {Goal 1} e {Goal 2} — {Tutor name} si concentra sui contesti reali che contano di più',
      'Personalizzato per {User name}',
    ],
    [
      '{Tutor name} corregge subito la tua pronuncia — come un insegnante privato, 24/7',
      'AI in tempo reale · Senza giudizio · Sempre paziente',
    ],
    [
      'Dopo {6 months}, parlerai inglese con la naturalezza di una conversazione quotidiana',
      'Basato su oltre 10.000 studenti che hanno raggiunto il livello {Level}',
    ],
  ],

  ru: [
    [
      'Всего {10 minutes} в день — уверенно говорите по-английски в ситуациях {Goal 1} и {Goal 2}',
      'Обязательство {Tutor Name} · Создано с учетом вашего личного пути',
    ],
    [
      '{Tutor name} — ваш ИИ-репетитор: знает ваши слабые места и подстраивает каждый урок под вас',
      'Не групповой урок · Создано только для {User name}',
    ],
    [
      'Цели: {Goal 1} и {Goal 2} — {Tutor name} фокусируется на реальных жизненных ситуациях, которые важнее всего',
      'Персонализировано для {User name}',
    ],
    [
      '{Tutor name} мгновенно исправляет ваше произношение — как личный преподаватель, 24/7',
      'ИИ в реальном времени · Без осуждения · Всегда терпелив',
    ],
    [
      'Через {6 months} вы будете говорить по-английски так же естественно, как в повседневной жизни',
      'Основано на опыте более 10 000 учащихся, достигших уровня {Level}',
    ],
  ],

  'zh-Hant': [
    [
      '每天只需 {10 minutes}，就能在 {Goal 1} 和 {Goal 2} 情境中自信說英語',
      '{Tutor Name} 的承諾 · 圍繞你的個人學習路徑打造',
    ],
    [
      '{Tutor name} 是你的 AI 導師 — 了解你的弱點，並依你調整每一堂課',
      '不是團體課 · 只為 {User name} 打造',
    ],
    [
      '目標：{Goal 1} 和 {Goal 2} — {Tutor name} 專注於最重要的真實生活情境',
      '為 {User name} 量身打造',
    ],
    [
      '{Tutor name} 會即時糾正你的發音 — 就像一位私人老師，24/7 陪伴你',
      '即時 AI · 不帶批判 · 永遠耐心',
    ],
    [
      '經過 {6 months}，你說英語會像日常對話一樣自然',
      '以超過 10,000 名達到 {Level} 的學習者為基礎',
    ],
  ],

  ko: [
    [
      '하루 {10 minutes}만으로 — {Goal 1}와 {Goal 2} 상황에서 자신 있게 영어로 말하세요',
      '{Tutor Name}의 약속 · 당신의 개인 학습 여정에 맞춰 설계되었습니다',
    ],
    [
      '{Tutor name}는 당신의 AI 튜터입니다 — 약한 부분을 파악하고 모든 수업을 당신에게 맞춰 조정합니다',
      '그룹 수업이 아닙니다 · 오직 {User name}만을 위해 만들어졌습니다',
    ],
    [
      '목표: {Goal 1}와 {Goal 2} — {Tutor name}는 가장 중요한 실제 생활 맥락에 집중합니다',
      '{User name} 맞춤형',
    ],
    [
      '{Tutor name}가 당신의 발음을 즉시 교정합니다 — 개인 과외 선생님처럼, 24/7',
      '실시간 AI · 판단하지 않음 · 언제나 인내심 있게',
    ],
    [
      '{6 months} 후에는 일상 대화처럼 자연스럽게 영어를 말하게 됩니다',
      '{Level}에 도달한 10,000명 이상의 학습자를 바탕으로 합니다',
    ],
  ],

  id: [
    [
      'Hanya {10 minutes} sehari — berbicara bahasa Inggris dengan percaya diri dalam {Goal 1} & {Goal 2}',
      'Komitmen {Tutor Name} · Dibangun sesuai perjalanan pribadimu',
    ],
    [
      '{Tutor name} adalah tutor AI kamu — mengetahui kelemahanmu dan menyesuaikan setiap pelajaran untukmu',
      'Bukan kelas grup · Dibuat khusus untuk {User name}',
    ],
    [
      'Tujuan: {Goal 1} & {Goal 2} — {Tutor name} berfokus pada konteks kehidupan nyata yang paling penting',
      'Dipersonalisasi untuk {User name}',
    ],
    [
      '{Tutor name} langsung mengoreksi pengucapanmu — seperti guru privat, 24/7',
      'AI real-time · Tanpa menghakimi · Selalu sabar',
    ],
    [
      'Setelah {6 months}, kamu akan berbicara bahasa Inggris sealami percakapan sehari-hari',
      'Berdasarkan 10.000+ pelajar yang mencapai {Level}',
    ],
  ],

  bn: [
    [
      'প্রতিদিন মাত্র {10 minutes} — {Goal 1} ও {Goal 2} পরিস্থিতিতে আত্মবিশ্বাসের সঙ্গে ইংরেজি বলুন',
      '{Tutor Name}-এর অঙ্গীকার · আপনার ব্যক্তিগত পথকে ঘিরে তৈরি',
    ],
    [
      '{Tutor name} আপনার AI Tutor — আপনার দুর্বল দিকগুলো জানে এবং প্রতিটি পাঠ আপনাকে অনুযায়ী মানিয়ে দেয়',
      'এটি গ্রুপ ক্লাস নয় · শুধু {User name}-এর জন্য তৈরি',
    ],
    [
      'লক্ষ্য: {Goal 1} ও {Goal 2} — {Tutor name} সবচেয়ে গুরুত্বপূর্ণ বাস্তব জীবনের প্রেক্ষাপটে মনোযোগ দেয়',
      '{User name}-এর জন্য ব্যক্তিগতকৃত',
    ],
    [
      '{Tutor name} সঙ্গে সঙ্গে আপনার উচ্চারণ ঠিক করে — যেন একজন ব্যক্তিগত শিক্ষক, 24/7',
      'রিয়েল-টাইম AI · বিচারহীন · সবসময় ধৈর্যশীল',
    ],
    [
      '{6 months} পরে, আপনি দৈনন্দিন কথোপকথনের মতো স্বাভাবিকভাবে ইংরেজি বলবেন',
      '{Level} অর্জন করা 10,000+ শিক্ষার্থীর ভিত্তিতে',
    ],
  ],

  ta: [
    [
      'தினமும் வெறும் {10 minutes} மட்டும் — {Goal 1} மற்றும் {Goal 2} சூழல்களில் நம்பிக்கையுடன் ஆங்கிலம் பேசுங்கள்',
      '{Tutor Name} இன் அர்ப்பணிப்பு · உங்கள் தனிப்பட்ட பயணத்தை மையமாகக் கொண்டு உருவாக்கப்பட்டது',
    ],
    [
      '{Tutor name} உங்கள் AI டியூட்டர் — உங்கள் பலவீனங்களை அறிந்து ஒவ்வொரு பாடத்தையும் உங்களுக்கு ஏற்ப மாற்றுகிறது',
      'இது குழு வகுப்பு அல்ல · {User name} காக மட்டும் உருவாக்கப்பட்டது',
    ],
    [
      'இலக்குகள்: {Goal 1} மற்றும் {Goal 2} — {Tutor name} மிகவும் முக்கியமான நிஜ வாழ்க்கை சூழல்களில் கவனம் செலுத்துகிறது',
      '{User name} காக தனிப்பயனாக்கப்பட்டது',
    ],
    [
      '{Tutor name} உங்கள் உச்சரிப்பை உடனே திருத்துகிறது — தனிப்பட்ட ஆசிரியரைப் போல, 24/7',
      'நேரடி AI · தீர்ப்பிடாது · எப்போதும் பொறுமை',
    ],
    [
      '{6 months} க்கு பிறகு, நீங்கள் அன்றாட உரையாடலைப் போல இயல்பாக ஆங்கிலம் பேசுவீர்கள்',
      '{Level} அடைந்த 10,000+ கற்றலாளர்களை அடிப்படையாகக் கொண்டது',
    ],
  ],

  mr: [
    [
      'दररोज फक्त {10 minutes} — {Goal 1} आणि {Goal 2} मध्ये आत्मविश्वासाने इंग्रजी बोला',
      '{Tutor Name} ची वचनबद्धता · तुमच्या वैयक्तिक प्रवासाभोवती तयार केलेले',
    ],
    [
      '{Tutor name} तुमचा AI Tutor आहे — तो तुमचे कमकुवत भाग ओळखतो आणि प्रत्येक धडा तुमच्यासाठी जुळवतो',
      'हा गटवर्ग नाही · फक्त {User name} साठी तयार केलेले',
    ],
    [
      'उद्दिष्टे: {Goal 1} आणि {Goal 2} — {Tutor name} सर्वात महत्त्वाच्या वास्तविक जीवनातील संदर्भांवर लक्ष केंद्रित करतो',
      '{User name} साठी वैयक्तिकृत',
    ],
    [
      '{Tutor name} तुमचा उच्चार लगेच दुरुस्त करतो — खाजगी शिक्षकासारखा, 24/7',
      'रिअल-टाइम AI · कोणताही न्याय नाही · नेहमी संयमी',
    ],
    [
      '{6 months} नंतर, तुम्ही दैनंदिन संभाषणाइतके नैसर्गिकपणे इंग्रजी बोलाल',
      '{Level} गाठलेल्या 10,000+ शिकणाऱ्यांच्या आधारावर',
    ],
  ],

  ms: [
    [
      'Hanya {10 minutes} sehari — bertutur bahasa Inggeris dengan yakin dalam {Goal 1} & {Goal 2}',
      'Komitmen {Tutor Name} · Dibina berdasarkan laluan peribadi anda',
    ],
    [
      '{Tutor name} ialah Tutor AI anda — mengetahui kelemahan anda dan menyesuaikan setiap pelajaran untuk anda',
      'Bukan kelas berkumpulan · Dibuat khas untuk {User name}',
    ],
    [
      'Matlamat: {Goal 1} & {Goal 2} — {Tutor name} memberi tumpuan kepada konteks kehidupan sebenar yang paling penting',
      'Diperibadikan untuk {User name}',
    ],
    [
      '{Tutor name} membetulkan sebutan anda serta-merta — seperti guru peribadi, 24/7',
      'AI masa nyata · Tanpa menghakimi · Sentiasa sabar',
    ],
    [
      'Selepas {6 months}, anda akan bertutur bahasa Inggeris senatural perbualan harian',
      'Berdasarkan 10,000+ pelajar yang mencapai {Level}',
    ],
  ],

  kk: [
    [
      'Күніне небәрі {10 minutes} — {Goal 1} және {Goal 2} жағдайларында ағылшынша сенімді сөйлеңіз',
      '{Tutor Name} міндеттемесі · Жеке жолыңызға сай құрылған',
    ],
    [
      '{Tutor name} — сіздің AI Tutor-ыңыз: әлсіз тұстарыңызды біледі және әр сабақты сізге бейімдейді',
      'Топтық сабақ емес · Тек {User name} үшін жасалған',
    ],
    [
      'Мақсаттар: {Goal 1} және {Goal 2} — {Tutor name} ең маңызды шынайы өмір жағдайларына назар аударады',
      '{User name} үшін жекелендірілген',
    ],
    [
      '{Tutor name} айтылымыңызды бірден түзетеді — жеке мұғалім сияқты, 24/7',
      'Нақты уақыттағы AI · Сынамайды · Әрқашан сабырлы',
    ],
    [
      '{6 months} кейін сіз ағылшынша күнделікті әңгімедей табиғи сөйлейтін боласыз',
      '{Level} деңгейіне жеткен 10,000+ оқушыға негізделген',
    ],
  ],

  da: [
    [
      'Bare {10 minutes} om dagen — tal engelsk med selvtillid i {Goal 1} & {Goal 2}',
      '{Tutor Name}s løfte · Bygget op omkring din personlige rejse',
    ],
    [
      '{Tutor name} er din AI-tutor — kender dine svage punkter og tilpasser hver lektion til dig',
      'Ikke en gruppeundervisning · Lavet kun til {User name}',
    ],
    [
      'Mål: {Goal 1} & {Goal 2} — {Tutor name} fokuserer på de virkelige hverdagssituationer, der betyder mest',
      'Personligt tilpasset til {User name}',
    ],
    [
      '{Tutor name} retter straks din udtale — som en privatlærer, 24/7',
      'AI i realtid · Uden at dømme · Altid tålmodig',
    ],
    [
      'Efter {6 months} vil du tale engelsk lige så naturligt som i en hverdagssamtale',
      'Baseret på 10.000+ elever, der nåede {Level}',
    ],
  ],

  cs: [
    [
      'Jen {10 minutes} denně — mluvte anglicky sebevědomě v situacích {Goal 1} & {Goal 2}',
      'Závazek {Tutor Name} · Vytvořeno kolem vaší osobní cesty',
    ],
    [
      '{Tutor name} je váš AI tutor — zná vaše slabá místa a přizpůsobuje každou lekci vám',
      'Není to skupinová lekce · Vytvořeno jen pro {User name}',
    ],
    [
      'Cíle: {Goal 1} & {Goal 2} — {Tutor name} se zaměřuje na skutečné životní situace, na kterých nejvíc záleží',
      'Přizpůsobeno pro {User name}',
    ],
    [
      '{Tutor name} okamžitě opravuje vaši výslovnost — jako soukromý učitel, 24/7',
      'AI v reálném čase · Bez odsuzování · Vždy trpělivá',
    ],
    [
      'Po {6 months} budete mluvit anglicky stejně přirozeně jako v běžné konverzaci',
      'Na základě 10 000+ studentů, kteří dosáhli úrovně {Level}',
    ],
  ],

  sk: [
    [
      'Len {10 minutes} denne — hovorte po anglicky sebavedomo v situáciách {Goal 1} & {Goal 2}',
      'Záväzok {Tutor Name} · Vytvorené okolo vašej osobnej cesty',
    ],
    [
      '{Tutor name} je váš AI tutor — pozná vaše slabé miesta a prispôsobuje každú lekciu vám',
      'Nie je to skupinová hodina · Vytvorené len pre {User name}',
    ],
    [
      'Ciele: {Goal 1} & {Goal 2} — {Tutor name} sa sústreďuje na skutočné životné situácie, na ktorých najviac záleží',
      'Prispôsobené pre {User name}',
    ],
    [
      '{Tutor name} okamžite opravuje vašu výslovnosť — ako súkromný učiteľ, 24/7',
      'AI v reálnom čase · Bez odsudzovania · Vždy trpezlivá',
    ],
    [
      'Po {6 months} budete hovoriť po anglicky rovnako prirodzene ako v každodennom rozhovore',
      'Na základe 10 000+ študentov, ktorí dosiahli úroveň {Level}',
    ],
  ],

  hu: [
    [
      'Napi mindössze {10 minutes} — beszélj magabiztosan angolul {Goal 1} és {Goal 2} helyzetekben',
      '{Tutor Name} ígérete · A személyes utadra szabva',
    ],
    [
      '{Tutor name} a te AI tutorod — ismeri a gyenge pontjaidat, és minden leckét hozzád igazít',
      'Nem csoportos óra · Csak {User name} számára készült',
    ],
    [
      'Célok: {Goal 1} és {Goal 2} — {Tutor name} azokra a való életbeli helyzetekre összpontosít, amelyek a legtöbbet számítanak',
      '{User name} számára személyre szabva',
    ],
    [
      '{Tutor name} azonnal kijavítja a kiejtésedet — mint egy magántanár, 24/7',
      'Valós idejű AI · Ítélkezés nélkül · Mindig türelmes',
    ],
    [
      '{6 months} után olyan természetesen fogsz angolul beszélni, mint egy hétköznapi beszélgetésben',
      'Több mint 10 000 tanuló alapján, akik elérték a(z) {Level} szintet',
    ],
  ],

  ro: [
    [
      'Doar {10 minutes} pe zi — vorbește engleză cu încredere în situațiile {Goal 1} & {Goal 2}',
      'Angajamentul {Tutor Name} · Construit în jurul parcursului tău personal',
    ],
    [
      '{Tutor name} este tutorul tău AI — îți cunoaște punctele slabe și adaptează fiecare lecție pentru tine',
      'Nu este un curs de grup · Creat doar pentru {User name}',
    ],
    [
      'Obiective: {Goal 1} & {Goal 2} — {Tutor name} se concentrează pe contextele reale de viață care contează cel mai mult',
      'Personalizat pentru {User name}',
    ],
    [
      '{Tutor name} îți corectează pronunția instantaneu — ca un profesor particular, 24/7',
      'AI în timp real · Fără a judeca · Mereu răbdător',
    ],
    [
      'După {6 months}, vei vorbi engleza la fel de natural ca într-o conversație de zi cu zi',
      'Bazat pe peste 10.000 de cursanți care au atins nivelul {Level}',
    ],
  ],

  bg: [
    [
      'Само {10 minutes} на ден — говорете уверено английски в ситуации {Goal 1} и {Goal 2}',
      'Ангажиментът на {Tutor Name} · Изграден около вашия личен път',
    ],
    [
      '{Tutor name} е вашият AI Tutor — познава слабите ви места и адаптира всеки урок към вас',
      'Не е групов курс · Създадено само за {User name}',
    ],
    [
      'Цели: {Goal 1} и {Goal 2} — {Tutor name} се фокусира върху реалните житейски ситуации, които са най-важни',
      'Персонализирано за {User name}',
    ],
    [
      '{Tutor name} коригира произношението ви мигновено — като личен учител, 24/7',
      'AI в реално време · Без осъждане · Винаги търпелив',
    ],
    [
      'След {6 months} ще говорите английски толкова естествено, колкото в ежедневен разговор',
      'Базирано на 10 000+ учащи, достигнали ниво {Level}',
    ],
  ],

  sr: [
    [
      'Само {10 minutes} дневно — говорите енглески самоуверено у ситуацијама {Goal 1} & {Goal 2}',
      'Посвећеност {Tutor Name} · Направљено око вашег личног пута',
    ],
    [
      '{Tutor name} је ваш AI Tutor — зна ваше слабе тачке и прилагођава сваку лекцију вама',
      'Није групни час · Направљено само за {User name}',
    ],
    [
      'Циљеви: {Goal 1} & {Goal 2} — {Tutor name} се фокусира на стварне животне ситуације које су најважније',
      'Персонализовано за {User name}',
    ],
    [
      '{Tutor name} одмах исправља ваш изговор — као приватни учитељ, 24/7',
      'AI у реалном времену · Без осуђивања · Увек стрпљив',
    ],
    [
      'После {6 months}, говорићете енглески природно као у свакодневном разговору',
      'Засновано на 10.000+ ученика који су достигли ниво {Level}',
    ],
  ],

  hr: [
    [
      'Samo {10 minutes} dnevno — govorite engleski samouvjereno u situacijama {Goal 1} & {Goal 2}',
      'Predanost {Tutor Name}a · Izgrađeno oko vašeg osobnog puta',
    ],
    [
      '{Tutor name} je vaš AI tutor — zna vaše slabe točke i prilagođava svaku lekciju vama',
      'Nije grupni tečaj · Napravljeno samo za {User name}',
    ],
    [
      'Ciljevi: {Goal 1} & {Goal 2} — {Tutor name} se fokusira na stvarne životne situacije koje su najvažnije',
      'Personalizirano za {User name}',
    ],
    [
      '{Tutor name} odmah ispravlja vaš izgovor — kao privatni učitelj, 24/7',
      'AI u stvarnom vremenu · Bez osuđivanja · Uvijek strpljiv',
    ],
    [
      'Nakon {6 months}, govorit ćete engleski jednako prirodno kao u svakodnevnom razgovoru',
      'Temeljeno na 10.000+ polaznika koji su dosegli razinu {Level}',
    ],
  ],

  sl: [
    [
      'Le {10 minutes} na dan — samozavestno govorite angleško v situacijah {Goal 1} & {Goal 2}',
      'Zaveza {Tutor Name} · Zgrajeno okoli vaše osebne poti',
    ],
    [
      '{Tutor name} je vaš AI tutor — pozna vaše šibke točke in vsako lekcijo prilagodi vam',
      'Ni skupinski tečaj · Narejeno samo za {User name}',
    ],
    [
      'Cilji: {Goal 1} & {Goal 2} — {Tutor name} se osredotoča na resnične življenjske situacije, ki so najpomembnejše',
      'Prilagojeno za {User name}',
    ],
    [
      '{Tutor name} takoj popravi vašo izgovorjavo — kot zasebni učitelj, 24/7',
      'AI v realnem času · Brez obsojanja · Vedno potrpežljiv',
    ],
    [
      'Po {6 months} boste angleško govorili tako naravno kot v vsakdanjem pogovoru',
      'Na podlagi 10.000+ učencev, ki so dosegli raven {Level}',
    ],
  ],

  sq: [
    [
      'Vetëm {10 minutes} në ditë — flisni anglisht me vetëbesim në situatat {Goal 1} & {Goal 2}',
      'Angazhimi i {Tutor Name} · I ndërtuar rreth rrugëtimit tuaj personal',
    ],
    [
      '{Tutor name} është tutori juaj AI — njeh pikat tuaja të dobëta dhe përshtat çdo mësim për ju',
      'Nuk është klasë në grup · Krijuar vetëm për {User name}',
    ],
    [
      'Qëllimet: {Goal 1} & {Goal 2} — {Tutor name} përqendrohet te situatat reale të jetës që kanë më shumë rëndësi',
      'I personalizuar për {User name}',
    ],
    [
      '{Tutor name} korrigjon menjëherë shqiptimin tuaj — si një mësues privat, 24/7',
      'AI në kohë reale · Pa gjykim · Gjithmonë i duruar',
    ],
    [
      'Pas {6 months}, do të flisni anglisht po aq natyrshëm sa në bisedat e përditshme',
      'Bazuar në 10,000+ nxënës që arritën nivelin {Level}',
    ],
  ],

  ka: [
    [
      'დღეში მხოლოდ {10 minutes} — ისაუბრეთ ინგლისურად თავდაჯერებით {Goal 1} და {Goal 2} სიტუაციებში',
      '{Tutor Name}-ის ვალდებულება · შექმნილია თქვენი პირადი გზის გარშემო',
    ],
    [
      '{Tutor name} თქვენი AI Tutor-ია — იცის თქვენი სუსტი მხარეები და ყველა გაკვეთილს თქვენზე აწყობს',
      'ეს არ არის ჯგუფური კლასი · შექმნილია მხოლოდ {User name}-ისთვის',
    ],
    [
      'მიზნები: {Goal 1} და {Goal 2} — {Tutor name} ყურადღებას ამახვილებს იმ რეალურ ცხოვრებისეულ კონტექსტებზე, რომლებიც ყველაზე მნიშვნელოვანია',
      'პერსონალიზებულია {User name}-ისთვის',
    ],
    [
      '{Tutor name} თქვენს გამოთქმას მყისიერად ასწორებს — როგორც პირადი მასწავლებელი, 24/7',
      'რეალურ დროში AI · განსჯის გარეშე · ყოველთვის მომთმენი',
    ],
    [
      '{6 months} შემდეგ ინგლისურად ისაუბრებთ ისე ბუნებრივად, როგორც ყოველდღიურ საუბარში',
      'ეფუძნება 10,000+ მოსწავლეს, რომლებმაც მიაღწიეს {Level}-ს',
    ],
  ],

  is: [
    [
      'Aðeins {10 minutes} á dag — talaðu ensku af öryggi við {Goal 1} & {Goal 2}',
      'Fyrirheit {Tutor Name} · Byggt í kringum þína persónulegu leið',
    ],
    [
      '{Tutor name} er AI-kennarinn þinn — þekkir veikleikana þína og aðlagar hverja kennslustund að þér',
      'Ekki hóptími · Gert aðeins fyrir {User name}',
    ],
    [
      'Markmið: {Goal 1} & {Goal 2} — {Tutor name} einbeitir sér að þeim raunverulegu aðstæðum sem skipta mestu máli',
      'Sérsniðið fyrir {User name}',
    ],
    [
      '{Tutor name} leiðréttir framburðinn þinn samstundis — eins og einkakennari, allan sólarhringinn',
      'AI í rauntíma · Dæmir ekki · Alltaf þolinmóður',
    ],
    [
      'Eftir {6 months} muntu tala ensku jafn eðlilega og í daglegum samræðum',
      'Byggt á 10.000+ nemendum sem náðu {Level}',
    ],
  ],

  ne: [
    [
      'दिनमा केवल {10 minutes} — {Goal 1} र {Goal 2} परिस्थितिमा आत्मविश्वासका साथ अंग्रेजी बोल्नुहोस्',
      '{Tutor Name} को प्रतिबद्धता · तपाईंको व्यक्तिगत यात्रालाई केन्द्रमा राखेर बनाइएको',
    ],
    [
      '{Tutor name} तपाईंको AI Tutor हो — तपाईंका कमजोर पक्षहरू जान्दछ र हरेक पाठ तपाईंअनुसार मिलाउँछ',
      'यो समूह कक्षा होइन · केवल {User name} का लागि बनाइएको',
    ],
    [
      'लक्ष्यहरू: {Goal 1} र {Goal 2} — {Tutor name} सबैभन्दा महत्त्वपूर्ण वास्तविक जीवनका सन्दर्भहरूमा केन्द्रित हुन्छ',
      '{User name} का लागि वैयक्तिकृत',
    ],
    [
      '{Tutor name} ले तपाईंको उच्चारण तुरुन्त सच्याउँछ — निजी शिक्षकजस्तै, 24/7',
      'रियल-टाइम AI · कुनै पूर्वाग्रह बिना · सधैं धैर्यवान',
    ],
    [
      '{6 months} पछि, तपाईं दैनिक कुराकानीजत्तिकै स्वाभाविक रूपमा अंग्रेजी बोल्नुहुनेछ',
      '{Level} हासिल गरेका 10,000+ सिक्नेहरूमा आधारित',
    ],
  ],

  ur: [
    [
      'روزانہ صرف {10 minutes} — {Goal 1} اور {Goal 2} میں اعتماد کے ساتھ انگریزی بولیں',
      '{Tutor Name} کا عزم · آپ کے ذاتی سفر کے مطابق تیار کیا گیا',
    ],
    [
      '{Tutor name} آپ کا AI Tutor ہے — آپ کی کمزوریاں جانتا ہے اور ہر سبق آپ کے مطابق ڈھالتا ہے',
      'یہ گروپ کلاس نہیں ہے · صرف {User name} کے لیے بنایا گیا',
    ],
    [
      'اہداف: {Goal 1} اور {Goal 2} — {Tutor name} حقیقی زندگی کے ان مواقع پر توجہ دیتا ہے جو سب سے زیادہ اہم ہیں',
      '{User name} کے لیے ذاتی نوعیت کے مطابق',
    ],
    [
      '{Tutor name} آپ کے تلفظ کو فوراً درست کرتا ہے — بالکل ایک نجی استاد کی طرح، 24/7',
      'ریئل ٹائم AI · بغیر کسی ججمنٹ کے · ہمیشہ صبر والا',
    ],
    [
      '{6 months} کے بعد، آپ روزمرہ گفتگو کی طرح فطری انداز میں انگریزی بولیں گے',
      '{Level} تک پہنچنے والے 10,000+ سیکھنے والوں کی بنیاد پر',
    ],
  ],

  pa: [
    [
      'ਹਰ ਰੋਜ਼ ਸਿਰਫ਼ {10 minutes} — {Goal 1} ਅਤੇ {Goal 2} ਸਥਿਤੀਆਂ ਵਿੱਚ ਵਿਸ਼ਵਾਸ ਨਾਲ ਅੰਗਰੇਜ਼ੀ ਬੋਲੋ',
      '{Tutor Name} ਦੀ ਵਚਨਬੱਧਤਾ · ਤੁਹਾਡੇ ਨਿੱਜੀ ਸਫ਼ਰ ਨੂੰ ਧਿਆਨ ਵਿੱਚ ਰੱਖ ਕੇ ਬਣਾਇਆ ਗਿਆ',
    ],
    [
      '{Tutor name} ਤੁਹਾਡਾ AI Tutor ਹੈ — ਇਹ ਤੁਹਾਡੀਆਂ ਕਮਜ਼ੋਰੀਆਂ ਜਾਣਦਾ ਹੈ ਅਤੇ ਹਰ ਪਾਠ ਤੁਹਾਡੇ ਲਈ ਢਾਲਦਾ ਹੈ',
      'ਇਹ ਗਰੁੱਪ ਕਲਾਸ ਨਹੀਂ ਹੈ · ਸਿਰਫ਼ {User name} ਲਈ ਬਣਾਇਆ ਗਿਆ',
    ],
    [
      "ਲਕਸ਼: {Goal 1} ਅਤੇ {Goal 2} — {Tutor name} ਉਹਨਾਂ ਅਸਲ ਜ਼ਿੰਦਗੀ ਵਾਲੇ ਸੰਦਰਭਾਂ 'ਤੇ ਧਿਆਨ ਦਿੰਦਾ ਹੈ ਜੋ ਸਭ ਤੋਂ ਵੱਧ ਮਹੱਤਵ ਰੱਖਦੇ ਹਨ",
      '{User name} ਲਈ ਨਿੱਜੀਕ੍ਰਿਤ',
    ],
    [
      '{Tutor name} ਤੁਹਾਡਾ ਉਚਾਰਨ ਤੁਰੰਤ ਠੀਕ ਕਰਦਾ ਹੈ — ਇੱਕ ਨਿੱਜੀ ਅਧਿਆਪਕ ਵਾਂਗ, 24/7',
      'ਰੀਅਲ-ਟਾਈਮ AI · ਬਿਨਾਂ ਜੱਜ ਕੀਤੇ · ਹਮੇਸ਼ਾਂ ਧੀਰਜਵਾਨ',
    ],
    [
      '{6 months} ਬਾਅਦ, ਤੁਸੀਂ ਅੰਗਰੇਜ਼ੀ ਇੰਨੀ ਕੁਦਰਤੀ ਤਰ੍ਹਾਂ ਬੋਲੋਗੇ ਜਿਵੇਂ ਰੋਜ਼ਾਨਾ ਗੱਲਬਾਤ ਕਰਦੇ ਹੋ',
      "{Level} ਤੱਕ ਪਹੁੰਚਣ ਵਾਲੇ 10,000+ ਸਿਖਿਆਰਥੀਆਂ ਦੇ ਆਧਾਰ 'ਤੇ",
    ],
  ],

  lo: [
    [
      'ພຽງ {10 minutes} ຕໍ່ມື້ — ເວົ້າພາສາອັງກິດຢ່າງມັ້ນໃຈໃນສະຖານະການ {Goal 1} & {Goal 2}',
      'ຄຳມຸ່ງໝັ້ນຂອງ {Tutor Name} · ສ້າງຂຶ້ນຮອບເສັ້ນທາງສ່ວນຕົວຂອງທ່ານ',
    ],
    [
      '{Tutor name} ແມ່ນ AI Tutor ຂອງທ່ານ — ຮູ້ຈຸດອ່ອນຂອງທ່ານ ແລະປັບແຕ່ລະບົດຮຽນໃຫ້ເໝາະກັບທ່ານ',
      'ບໍ່ແມ່ນຫ້ອງຮຽນແບບກຸ່ມ · ສ້າງຂຶ້ນເພື່ອ {User name} ເທົ່ານັ້ນ',
    ],
    [
      'ເປົ້າໝາຍ: {Goal 1} & {Goal 2} — {Tutor name} ມຸ່ງເນັ້ນໄປທີ່ບໍລິບົດຊີວິດຈິງທີ່ສຳຄັນທີ່ສຸດ',
      'ປັບໃຫ້ເໝາະສຳລັບ {User name}',
    ],
    [
      '{Tutor name} ແກ້ໄຂການອອກສຽງຂອງທ່ານໄດ້ທັນທີ — ເໝືອນຄູສອນສ່ວນຕົວ, 24/7',
      'AI ແບບເວລາຈິງ · ບໍ່ຕັດສິນ · ອົດທົນສະເໝີ',
    ],
    [
      'ຫຼັງຈາກ {6 months}, ທ່ານຈະເວົ້າພາສາອັງກິດໄດ້ເປັນທຳມະຊາດເໝືອນການສົນທະນາໃນຊີວິດປະຈຳວັນ',
      'ອີງໃສ່ຜູ້ຮຽນ 10,000+ ຄົນທີ່ບັນລຸ {Level}',
    ],
  ],

  el: [
    [
      'Μόλις {10 minutes} την ημέρα — μιλήστε αγγλικά με αυτοπεποίθηση σε {Goal 1} & {Goal 2}',
      'Η δέσμευση του {Tutor Name} · Σχεδιασμένο γύρω από τη δική σας προσωπική πορεία',
    ],
    [
      'Ο/Η {Tutor name} είναι ο AI Tutor σας — γνωρίζει τα αδύναμα σημεία σας και προσαρμόζει κάθε μάθημα σε εσάς',
      'Όχι ομαδικό μάθημα · Φτιαγμένο μόνο για τον/την {User name}',
    ],
    [
      'Στόχοι: {Goal 1} & {Goal 2} — ο/η {Tutor name} εστιάζει στα πραγματικά καθημερινά πλαίσια που έχουν τη μεγαλύτερη σημασία',
      'Εξατομικευμένο για τον/την {User name}',
    ],
    [
      'Ο/Η {Tutor name} διορθώνει αμέσως την προφορά σας — σαν ιδιωτικός δάσκαλος, 24/7',
      'AI σε πραγματικό χρόνο · Χωρίς κριτική · Πάντα υπομονετικός/ή',
    ],
    [
      'Μετά από {6 months}, θα μιλάτε αγγλικά τόσο φυσικά όσο μια καθημερινή συζήτηση',
      'Βασισμένο σε 10.000+ μαθητές που έφτασαν στο επίπεδο {Level}',
    ],
  ],
};

const FALLBACK_CODE = 'en';

@Injectable()
export class SettingsPlanService {
  constructor() {}

  /**
   * Trả về mảng 5 PlanCard đã được điền đầy đủ thông tin cá nhân hoá,
   * ngôn ngữ dựa theo countryCode của user.
   */
  async handlePlan(params: HandlePlanParams): Promise<PlanCard[]> {
    const { countryCode, survey, profile, tutorName } = params;

    const goal1 = survey.achievement?.[0] ?? '';
    const goal2 = survey.achievement?.[1] ?? '';
    const timePractice = survey.timePractice ?? '';
    const progress = survey.progress ?? '';
    const userName = profile.name ?? '';
    const level =
      mapLevelToDescription(profile.level === Level.C1 ? Level.C1 : profile.level + 1) ?? 'A1';
    // Lấy template theo ngôn ngữ, fallback về tiếng Anh nếu chưa có
    const templates = TRANSLATIONS[countryCode] ?? TRANSLATIONS[FALLBACK_CODE];

    const cards: PlanCard[] = templates.map(([rawLine1, rawLine2]) => ({
      title: this.interpolate(rawLine1, {
        goal1,
        goal2,
        userName,
        tutorName,
        timePractice,
        progress,
        level,
      }),
      subtitle: this.interpolate(rawLine2, {
        goal1,
        goal2,
        userName,
        tutorName,
        timePractice,
        progress,
        level,
      }),
    }));

    return cards;
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private interpolate(
    template: string,
    vars: {
      goal1: string;
      goal2: string;
      userName: string;
      tutorName: string;
      timePractice: string;
      progress: string;
      level: string;
    },
  ): string {
    return (
      template
        .replace(/\{Goal 1\}/g, vars.goal1)
        .replace(/\{Goal 2\}/g, vars.goal2)
        // CSV dùng cả "{Tutor Name}" (capital N) lẫn "{Tutor name}" (lowercase n)
        .replace(/\{Tutor Name\}/g, vars.tutorName)
        .replace(/\{Tutor name\}/g, vars.tutorName)
        .replace(/\{User name\}/g, vars.userName)
        .replace(/\{10 minutes\}/g, vars.timePractice)
        .replace(/\{6 months\}/g, vars.progress)
        .replace(/\{Level\}/g, vars.level)
    );
  }
}
