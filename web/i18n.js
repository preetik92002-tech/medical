// i18n.js - languages. UI: English, हिन्दी, বাংলা, தமிழ், मराठी.
// Part labels: English, Latin, हिन्दी (others fall back to English).
// DRAFT translations: please report mistakes so a native speaker can fix them.

export const UI_LANGS = { en: "English", hi: "हिन्दी", bn: "বাংলা", ta: "தமிழ்", mr: "मराठी" };
export const LABEL_LANGS = { en: "English", la: "Latina", hi: "हिन्दी" };

const S = {
  live:        { en: "Live", hi: "लाइव", bn: "লাইভ", ta: "நேரலை", mr: "लाइव्ह" },
  "3d":        { en: "3D", hi: "3D", bn: "3D", ta: "3D", mr: "3D" },
  topics:      { en: "Study", hi: "विषय", bn: "বিষয়", ta: "தலைப்புகள்", mr: "विषय" },
  wrist:       { en: "Ultrasound", hi: "कलाई", bn: "কব্জি", ta: "மணிக்கட்டு", mr: "मनगट" },
  quiz:        { en: "Quiz", hi: "प्रश्नोत्तरी", bn: "কুইজ", ta: "வினாடி வினா", mr: "प्रश्नमंजुषा" },
  credits:     { en: "Credits", hi: "श्रेय", bn: "কৃতজ্ঞতা", ta: "நன்றி", mr: "श्रेय" },
  study:       { en: "Study only", hi: "केवल अध्ययन", bn: "শুধু পড়ার জন্য", ta: "படிப்புக்கு மட்டும்", mr: "फक्त अभ्यास" },
  start:       { en: "Start camera", hi: "कैमरा शुरू", bn: "ক্যামেরা চালু", ta: "கேமரா தொடங்கு", mr: "कॅमेरा सुरू" },
  stopcam:     { en: "Stop camera", hi: "कैमरा बंद", bn: "ক্যামেরা বন্ধ", ta: "கேமரா நிறுத்து", mr: "कॅमेरा बंद" },
  demo:        { en: "Demo", hi: "डेमो", bn: "ডেমো", ta: "டெமோ", mr: "डेमो" },
  labels:      { en: "Labels", hi: "नाम", bn: "নাম", ta: "பெயர்கள்", mr: "नावे" },
  index:       { en: "Index", hi: "तर्जनी", bn: "তর্জনী", ta: "ஆள்காட்டி", mr: "तर्जनी" },
  middle:      { en: "Middle", hi: "मध्यमा", bn: "মধ্যমা", ta: "நடு", mr: "मधले" },
  ring:        { en: "Ring", hi: "अनामिका", bn: "অনামিকা", ta: "மோதிர", mr: "अनामिका" },
  pinky:       { en: "Little", hi: "कनिष्ठा", bn: "কনিষ্ঠা", ta: "சுண்டு", mr: "करंगळी" },
  fingerlive:  { en: "finger live", hi: "उंगली लाइव", bn: "আঙুল লাইভ", ta: "விரல் நேரலை", mr: "बोट लाइव्ह" },
  hand:        { en: "Hand", hi: "हाथ", bn: "হাত", ta: "கை", mr: "हात" },
  upper_limb:  { en: "Upper limb", hi: "ऊर्ध्व अंग", bn: "ঊর্ধ্ব অঙ্গ", ta: "மேல் மூட்டு", mr: "वरचा अवयव" },
  thorax:      { en: "Thorax", hi: "वक्ष", bn: "বক্ষ", ta: "மார்பு", mr: "छाती" },
  lower_limb:  { en: "Lower limb", hi: "निम्न अंग", bn: "নিম্ন অঙ্গ", ta: "கீழ் மூட்டு", mr: "खालचा अवयव" },
  abdomen_pelvis: { en: "Abdomen and pelvis", hi: "उदर और श्रोणि", bn: "উদর ও শ্রোণি", ta: "வயிறு மற்றும் இடுப்பு", mr: "उदर आणि श्रोणी" },
  bodym:       { en: "Body", hi: "शरीर", bn: "শরীর", ta: "உடல்", mr: "शरीर" },
  bodylive:    { en: "Body live", hi: "शरीर लाइव", bn: "শরীর লাইভ", ta: "உடல் நேரலை", mr: "शरीर लाइव्ह" },
  j_sh:        { en: "Shoulder", hi: "कंधा", bn: "কাঁধ", ta: "தோள்", mr: "खांदा" },
  j_el:        { en: "Elbow", hi: "कोहनी", bn: "কনুই", ta: "முழங்கை", mr: "कोपर" },
  j_hip:       { en: "Hip", hi: "कूल्हा", bn: "নিতম্ব", ta: "இடுப்பு", mr: "नितंब" },
  j_kn:        { en: "Knee", hi: "घुटना", bn: "হাঁটু", ta: "முழங்கால்", mr: "गुडघा" },
  working:     { en: "Working now", hi: "अभी काम कर रही", bn: "এখন কাজ করছে", ta: "இப்போது வேலை", mr: "आता काम करत आहे" },
  muscles:     { en: "Muscles", hi: "मांसपेशियाँ", bn: "পেশি", ta: "தசைகள்", mr: "स्नायू" },
  home:        { en: "Home", hi: "होम", bn: "হোম", ta: "முகப்பு", mr: "मुख्य" },
  home_h:      { en: "What do you want to study?", hi: "आप क्या पढ़ना चाहते हैं?", bn: "আপনি কী পড়তে চান?", ta: "நீங்கள் எதைப் படிக்க விரும்புகிறீர்கள்?", mr: "तुम्हाला काय शिकायचे आहे?" },
  home_sub:    { en: "Pick one. You can switch any time from the top bar.", hi: "एक चुनें। ऊपर की पट्टी से कभी भी बदलें।" },
  c_hand:      { en: "Hand live", hi: "हाथ लाइव" }, c_hand_s: { en: "Your camera moves a cut finger", hi: "कैमरा से उंगली का भीतरी भाग देखें" },
  c_body:      { en: "Body live", hi: "शरीर लाइव" }, c_body_s: { en: "Muscles and joints on you", hi: "आप पर मांसपेशियाँ और जोड़" },
  c_3d:        { en: "3D atlas", hi: "3D एटलस" }, c_3d_s: { en: "Head to toe: bones, teeth, muscles, nerves", hi: "सिर से पैर: हड्डी, दाँत, मांसपेशी, नस" },
  c_study:     { en: "Study", hi: "पढ़ाई" }, c_study_s: { en: "Syllabus chapters and viva", hi: "सिलेबस अध्याय और वाइवा" },
  c_us:        { en: "Ultrasound", hi: "अल्ट्रासाउंड" }, c_us_s: { en: "Wrist scan, probe by probe", hi: "कलाई का स्कैन" },
  c_quiz:      { en: "Quiz", hi: "क्विज़" }, c_quiz_s: { en: "Test yourself in 5 questions", hi: "5 सवालों में खुद को जाँचें" },
  i1:          { en: "Pick a card above", hi: "ऊपर एक कार्ड चुनें" },
  i2:          { en: "Allow the camera, or press Demo", hi: "कैमरा चालू करें, या डेमो दबाएँ" },
  i3:          { en: "Tap any name to read about it", hi: "किसी भी नाम को छूकर पढ़ें" },
  home_note:   { en: "For study only. Not for diagnosis.", hi: "केवल पढ़ाई के लिए। जाँच के लिए नहीं।" },
  skin:        { en: "Skin, hair, nails", hi: "त्वचा, बाल, नाखून", bn: "ত্বক, চুল, নখ", ta: "தோல், முடி, நகம்", mr: "त्वचा, केस, नखे" },
  head_neck:   { en: "Head and neck", hi: "सिर और गर्दन", bn: "মাথা ও ঘাড়", ta: "தலை மற்றும் கழுத்து", mr: "डोके आणि मान" },
  off:         { en: "Off", hi: "बंद", bn: "বন্ধ", ta: "அணை", mr: "बंद" },
  bodym:       { en: "Body", hi: "शरीर", bn: "শরীর", ta: "உடல்", mr: "शरीर" },
  bodylive:    { en: "Body live", hi: "शरीर लाइव", bn: "শরীর লাইভ", ta: "உடல் நேரலை", mr: "शरीर लाइव्ह" },
  working:     { en: "Working now", hi: "अभी काम कर रहे", bn: "এখন কাজ করছে", ta: "இப்போது வேலை செய்கிறது", mr: "आता काम करत आहे" },
  j_sh:        { en: "Shoulder", hi: "कंधा", bn: "কাঁধ", ta: "தோள்", mr: "खांदा" },
  j_el:        { en: "Elbow", hi: "कोहनी", bn: "কনুই", ta: "முழங்கை", mr: "कोपर" },
  j_hip:       { en: "Hip", hi: "कूल्हा", bn: "নিতম্ব", ta: "இடுப்பு", mr: "कंबर" },
  j_kn:        { en: "Knee", hi: "घुटना", bn: "হাঁটু", ta: "முழங்கால்", mr: "गुडघा" },
  h1:          { en: "Press Start camera", hi: "कैमरा शुरू दबाएँ", bn: "ক্যামেরা চালু চাপুন", ta: "கேமரா தொடங்கு அழுத்தவும்", mr: "कॅमेरा सुरू दाबा" },
  h2:          { en: "Show your palm and bend your finger", hi: "हथेली दिखाएँ और उंगली मोड़ें", bn: "হাতের তালু দেখান, আঙুল ভাঁজ করুন", ta: "உள்ளங்கையைக் காட்டி விரலை மடக்குங்கள்", mr: "तळहात दाखवा आणि बोट वाकवा" },
  h3:          { en: "Tap a name to learn it", hi: "सीखने के लिए नाम पर टैप करें", bn: "শিখতে নামে ট্যাপ করুন", ta: "கற்க பெயரைத் தட்டுங்கள்", mr: "शिकण्यासाठी नावावर टॅप करा" },
  gotit:       { en: "Got it", hi: "समझ गया", bn: "বুঝেছি", ta: "புரிந்தது", mr: "समजले" },
  key:         { en: "Key", hi: "सूची", bn: "তালিকা", ta: "பட்டியல்", mr: "यादी" },
  more:        { en: "More", hi: "और", bn: "আরও", ta: "மேலும்", mr: "अधिक" },
  namelang:    { en: "Part names in", hi: "अंगों के नाम", bn: "অংশের নাম", ta: "பாகப் பெயர்கள்", mr: "भागांची नावे" },
  theme:       { en: "Colour", hi: "रंग", bn: "রং", ta: "நிறம்", mr: "रंग" },
  howto:       { en: "How to use", hi: "कैसे इस्तेमाल करें", bn: "কীভাবে ব্যবহার করবেন", ta: "எப்படி பயன்படுத்துவது", mr: "कसे वापरावे" },
  record:      { en: "Record hand data", hi: "हाथ का डेटा रिकॉर्ड करें", bn: "হাতের ডেটা রেকর্ড", ta: "கை தரவைப் பதிவு செய்", mr: "हाताचा डेटा रेकॉर्ड करा" },
  mirror:      { en: "Mirror", hi: "दर्पण", bn: "আয়না", ta: "கண்ணாடி", mr: "आरसा" },
  spin:        { en: "Spin", hi: "घुमाएँ", bn: "ঘোরান", ta: "சுழற்று", mr: "फिरवा" },
  xray:        { en: "X-ray", hi: "एक्स-रे", bn: "এক্স-রে", ta: "எக்ஸ்-ரே", mr: "एक्स-रे" },
  gestures:    { en: "Gestures", hi: "इशारे", bn: "অঙ্গভঙ্গি", ta: "சைகைகள்", mr: "हावभाव" },
  reset:       { en: "Reset", hi: "रीसेट", bn: "রিসেট", ta: "மீட்டமை", mr: "रीसेट" },
  bones:       { en: "Bones", hi: "अस्थियाँ", bn: "হাড়", ta: "எலும்புகள்", mr: "हाडे" },
  tendons:     { en: "Tendons", hi: "कंडराएँ", bn: "টেন্ডন", ta: "தசைநாண்கள்", mr: "स्नायुबंध" },
  nerves:      { en: "Nerves", hi: "तंत्रिकाएँ", bn: "স্নায়ু", ta: "நரம்புகள்", mr: "मज्जातंतू" },
  vessels:     { en: "Vessels", hi: "वाहिकाएँ", bn: "রক্তনালী", ta: "குழாய்கள்", mr: "रक्तवाहिन्या" },
  organs:      { en: "Organs", hi: "अंग", bn: "অঙ্গ", ta: "உறுப்புகள்", mr: "अवयव" },
  search:      { en: "Search any topic", hi: "कोई भी विषय खोजें", bn: "যেকোনো বিষয় খুঁজুন", ta: "எந்த தலைப்பையும் தேடுங்கள்", mr: "कोणताही विषय शोधा" },
  newquiz:     { en: "New quiz", hi: "नई प्रश्नोत्तरी", bn: "নতুন কুইজ", ta: "புதிய வினாடி வினா", mr: "नवी प्रश्नमंजुषा" },
  readch:      { en: "Read the chapter", hi: "अध्याय पढ़ें", bn: "অধ্যায় পড়ুন", ta: "அத்தியாயம் படி", mr: "धडा वाचा" },
  see3d:       { en: "See in 3D", hi: "3D में देखें", bn: "3D-তে দেখুন", ta: "3D-யில் பார்", mr: "3D मध्ये पहा" },
  showans:     { en: "Show answer", hi: "उत्तर दिखाएँ", bn: "উত্তর দেখুন", ta: "பதிலைக் காட்டு", mr: "उत्तर दाखवा" },
  knew:        { en: "I knew it", hi: "मुझे पता था", bn: "জানতাম", ta: "எனக்குத் தெரியும்", mr: "मला माहीत होते" },
  notyet:      { en: "Not yet", hi: "अभी नहीं", bn: "এখনও না", ta: "இன்னும் இல்லை", mr: "अजून नाही" },
  keypoints:   { en: "Key points", hi: "मुख्य बिंदु", bn: "মূল কথা", ta: "முக்கிய குறிப்புகள்", mr: "मुख्य मुद्दे" },
  viva:        { en: "Viva practice", hi: "मौखिक अभ्यास", bn: "ভাইভা অনুশীলন", ta: "வாய்மொழி பயிற்சி", mr: "तोंडी सराव" },
};

let ui = localStorage.getItem("medsono-ui") || (navigator.language || "en").slice(0, 2);
if (!UI_LANGS[ui]) ui = "en";
let lab = localStorage.getItem("medsono-labels") || (ui === "hi" || ui === "mr" ? "hi" : "en");
const subs = new Set();

export const t = (key) => S[key]?.[ui] || S[key]?.en || key;
export const uiLang = () => ui;
export const labelLang = () => lab;
export const onLang = (f) => (subs.add(f), f());
export function setUi(l) { ui = l; localStorage.setItem("medsono-ui", l); document.documentElement.lang = l; apply(); subs.forEach((f) => f()); }
export function setLabelLang(l) { lab = l; localStorage.setItem("medsono-labels", l); subs.forEach((f) => f()); }
export function apply(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
}

// ------------------------------------------------ part names: [Latin, Hindi]
export const NAMES = {
  // finger section
  mc: ["Os metacarpi II", "द्वितीय करभास्थि"], jMCP: ["Art. metacarpophalangea (MCP)", "करभ-अंगुलास्थि संधि (MCP)"],
  p1: ["Phalanx proximalis", "समीपस्थ अंगुलास्थि"], extensor: ["Aponeurosis dorsalis", "पृष्ठीय कंडराकला"],
  jPIP: ["Art. interphalangea proximalis (PIP)", "समीपस्थ अंतरांगुलास्थि संधि (PIP)"], p2: ["Phalanx media", "मध्य अंगुलास्थि"],
  jDIP: ["Art. interphalangea distalis (DIP)", "दूरस्थ अंतरांगुलास्थि संधि (DIP)"],
  a2: ["Pars anularis vaginae fibrosae (A2)", "A2 वलय चरखी"], a4: ["Pars anularis vaginae fibrosae (A4)", "A4 वलय चरखी"],
  nerve: ["N. digitalis palmaris proprius", "अंगुली तंत्रिका"], artery: ["A. digitalis palmaris propria", "अंगुली धमनी"],
  pulp: ["Corpus adiposum (Pulpa digiti)", "अंगुली गूदा (वसा)"],
  // hand + wrist
  radius: ["Radius", "बहिःप्रकोष्ठिका (रेडियस)"], ulna: ["Ulna", "अन्तःप्रकोष्ठिका (अल्ना)"],
  fcr: ["Tendo m. flexoris carpi radialis", "FCR कंडरा"], palmaris_longus: ["Tendo m. palmaris longi", "पामारिस लॉन्गस कंडरा"],
  fds: ["Tendo m. flexoris digitorum superficialis", "सतही अंगुली आकुंचक कंडरा (FDS)"],
  fdp: ["Tendo m. flexoris digitorum profundi", "गहरी अंगुली आकुंचक कंडरा (FDP)"],
  fpl: ["Tendo m. flexoris pollicis longi", "अंगुष्ठ दीर्घ आकुंचक कंडरा (FPL)"],
  median_nerve: ["N. medianus", "मध्यिका तंत्रिका"], ulnar_nerve: ["N. ulnaris", "अल्नर तंत्रिका"], radial_nerve: ["N. radialis", "रेडियल तंत्रिका"],
  axillary_nerve: ["N. axillaris", "कक्षीय तंत्रिका"], musculocutaneous_nerve: ["N. musculocutaneus", "पेशीत्वचीय तंत्रिका"],
  radial_artery: ["A. radialis", "रेडियल धमनी"], ulnar_artery: ["A. ulnaris", "अल्नर धमनी"], brachial_artery: ["A. brachialis", "बाहु धमनी"],
  superficial_palmar_arch: ["Arcus palmaris superficialis", "सतही करतल चाप"], flexor_retinaculum: ["Retinaculum musculorum flexorum", "आकुंचक रेटिनाकुलम"],
  carpals: ["Ossa carpi", "मणिबंध अस्थियाँ"], metacarpal: ["Ossa metacarpi", "करभ अस्थियाँ"], thumb_metacarpal: ["Os metacarpi I", "प्रथम करभास्थि"],
  proximal_phalanx: ["Phalanx proximalis", "समीपस्थ अंगुलास्थि"], middle_phalanx: ["Phalanx media", "मध्य अंगुलास्थि"], distal_phalanx: ["Phalanx distalis", "दूरस्थ अंगुलास्थि"],
  mcp_joint: ["Art. metacarpophalangea", "MCP संधि"], pip_joint: ["Art. interphalangea proximalis", "PIP संधि"], dip_joint: ["Art. interphalangea distalis", "DIP संधि"],
  thumb_mcp_joint: ["Art. metacarpophalangea pollicis", "अंगूठे की MCP संधि"],
  clavicle: ["Clavicula", "हंसली"], scapula: ["Scapula", "स्कंधास्थि"], humerus: ["Humerus", "प्रगंडिका (ह्यूमरस)"],
  // thorax
  ribs: ["Costae", "पसलियाँ"], sternum: ["Sternum", "उरोस्थि"], thoracic_vertebrae: ["Vertebrae thoracicae", "वक्षीय कशेरुकाएँ"],
  trachea: ["Trachea et bronchi principales", "श्वासनली और मुख्य श्वसनी"], oesophagus: ["Oesophagus", "ग्रासनली"],
  aorta: ["Aorta", "महाधमनी"], brachiocephalic_trunk: ["Truncus brachiocephalicus", "बाहुशीर्षी धमनी काण्ड"],
  left_common_carotid: ["A. carotis communis sinistra", "बायीं सामान्य ग्रीवा धमनी"], left_subclavian: ["A. subclavia sinistra", "बायीं अधोजत्रुक धमनी"],
  svc: ["V. cava superior", "ऊर्ध्व महाशिरा"], pulmonary_trunk: ["Truncus pulmonalis", "फुप्फुसीय धमनी काण्ड"],
  phrenic_nerve: ["N. phrenicus", "मध्यपटीय (फ्रेनिक) तंत्रिका"], vagus_nerve: ["N. vagus", "वेगस तंत्रिका"],
  recurrent_laryngeal_nerve: ["N. laryngeus recurrens sinister", "बायीं प्रत्यावर्ती स्वरयंत्र तंत्रिका"],
  intercostal_nerve: ["N. intercostalis", "अंतरापर्शुक तंत्रिका"], intercostal_artery: ["A. intercostalis", "अंतरापर्शुक धमनी"], intercostal_vein: ["V. intercostalis", "अंतरापर्शुक शिरा"],
  heart: ["Cor", "हृदय"],
  // lower limb
  hip_bone: ["Os coxae", "नितंबास्थि"], femur: ["Femur", "ऊर्विका (फीमर)"], patella: ["Patella", "जानुफलक"], tibia: ["Tibia", "अंतर्जंघिका (टिबिया)"],
  fibula: ["Fibula", "बहिर्जंघिका (फिबुला)"], foot_bones: ["Ossa pedis", "पैर की अस्थियाँ"], sacrum: ["Os sacrum", "त्रिकास्थि"],
  femoral_nerve: ["N. femoralis", "ऊर्वी तंत्रिका"], saphenous_nerve: ["N. saphenus", "सैफीनस तंत्रिका"], femoral_artery: ["A. femoralis", "ऊर्वी धमनी"],
  femoral_vein: ["V. femoralis", "ऊर्वी शिरा"], great_saphenous_vein: ["V. saphena magna", "दीर्घ सैफीनस शिरा"], popliteal_artery: ["A. poplitea", "जानुपृष्ठ धमनी"],
  anterior_tibial_artery: ["A. tibialis anterior", "अग्र टिबियल धमनी"], posterior_tibial_artery: ["A. tibialis posterior", "पश्च टिबियल धमनी"],
  dorsalis_pedis_artery: ["A. dorsalis pedis", "पादपृष्ठ धमनी"], sciatic_nerve: ["N. ischiadicus", "कटिस्नायु (साइटिक) तंत्रिका"], tibial_nerve: ["N. tibialis", "टिबियल तंत्रिका"],
  common_peroneal_nerve: ["N. fibularis communis", "सामान्य पेरोनियल तंत्रिका"], deep_peroneal_nerve: ["N. fibularis profundus", "गहरी पेरोनियल तंत्रिका"],
  superficial_peroneal_nerve: ["N. fibularis superficialis", "सतही पेरोनियल तंत्रिका"],
  // abdomen and pelvis
  lumbar_vertebrae: ["Vertebrae lumbales", "कटि कशेरुकाएँ"], pelvis: ["Pelvis", "श्रोणि"], abdominal_aorta: ["Aorta abdominalis", "उदरीय महाधमनी"],
  common_iliac_artery: ["A. iliaca communis", "सामान्य श्रोणिफलक धमनी"], external_iliac_artery: ["A. iliaca externa", "बाह्य श्रोणिफलक धमनी"],
  internal_iliac_artery: ["A. iliaca interna", "आंतरिक श्रोणिफलक धमनी"], ivc: ["V. cava inferior", "अधो महाशिरा"], common_iliac_vein: ["V. iliaca communis", "सामान्य श्रोणिफलक शिरा"],
  ureter: ["Ureter", "मूत्रवाहिनी"], kidney: ["Ren", "वृक्क (गुर्दा)"], bladder: ["Vesica urinaria", "मूत्राशय"], inguinal_ligament: ["Ligamentum inguinale", "वंक्षण स्नायुबंध"],
};

/** Name of a part in the current label language. english = fallback name. */
export function partName(id, english) {
  const n = NAMES[id];
  if (lab === "la" && n) return n[0];
  if (lab === "hi" && n) return n[1];
  return english || id;
}
