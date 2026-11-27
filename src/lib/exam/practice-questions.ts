import { paperBlueprint, type QuestionTopic } from '@/lib/paper-blueprint';
export type Question = { id:number; topic:QuestionTopic; subject:string; text:string; hindi:string; options:string[]; correct:number; source:string; explanation:string };
// Authored review/practice draft, not a verbatim question bank or an approved official paper.
export const practiceQuestions:Question[] = [
  {
    "id": 1,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "The roots of x² − 5x + 6 are α, β. Without solving, find α³ + β³.",
    "hindi": "x² − 5x + 6 के मूल α, β हैं। मूल निकाले बिना α³ + β³ ज्ञात करें।",
    "options": [
      "25",
      "35",
      "45",
      "125"
    ],
    "correct": 1,
    "source": "NCERT Mathematics 10 · Polynomials",
    "explanation": "α+β=5, αβ=6; α³+β³=(α+β)³−3αβ(α+β)=125−90=35."
  },
  {
    "id": 2,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A quadratic x² − (k+2)x + 2k has equal roots. Find k.",
    "hindi": "x² − (k+2)x + 2k के मूल समान हैं। k ज्ञात करें।",
    "options": [
      "0",
      "1",
      "2",
      "4"
    ],
    "correct": 2,
    "source": "NCERT Mathematics 10 · Quadratic Equations",
    "explanation": "D=(k+2)²−8k=(k−2)²=0, hence k=2."
  },
  {
    "id": 3,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A two-digit number has digit sum 9. Reversing its digits increases it by 27. Find it.",
    "hindi": "दो अंकों की संख्या के अंकों का योग 9 है। अंक उलटने पर संख्या 27 बढ़ती है। मूल संख्या क्या है?",
    "options": [
      "36",
      "45",
      "54",
      "63"
    ],
    "correct": 0,
    "source": "NCERT Mathematics 10 · Pair of Linear Equations",
    "explanation": "a+b=9 and 9(b−a)=27; a=3, b=6. मूल संख्या 36 है।"
  },
  {
    "id": 4,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "An AP has 5th term 18 and 11th term 42. Find the sum of its first 10 terms.",
    "hindi": "AP का 5वाँ पद 18 तथा 11वाँ पद 42 है। प्रथम 10 पदों का योग क्या है?",
    "options": [
      "180",
      "190",
      "200",
      "210"
    ],
    "correct": 2,
    "source": "NCERT Mathematics 10 · Arithmetic Progressions",
    "explanation": "6d=24 so d=4; a=2; S₁₀=5(4+36)=200."
  },
  {
    "id": 5,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A point (k,2) is equidistant from (2,3) and (4,5). Find k.",
    "hindi": "बिंदु (k,2), (2,3) और (4,5) से समान दूरी पर है। k क्या है?",
    "options": [
      "3",
      "4",
      "5",
      "6"
    ],
    "correct": 2,
    "source": "NCERT Mathematics 10 · Coordinate Geometry",
    "explanation": "(k−2)²+1=(k−4)²+9; 4k=20, k=5."
  },
  {
    "id": 6,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A line parallel to BC intersects AB and AC at D and E. AD:DB=2:3. Find area(ADE):area(ABC).",
    "hindi": "BC के समांतर रेखा AB और AC को D,E पर काटती है। AD:DB=2:3 है। क्षेत्रफल ADE:ABC क्या है?",
    "options": [
      "2:3",
      "2:5",
      "4:9",
      "4:25"
    ],
    "correct": 3,
    "source": "NCERT Mathematics 10 · Triangles",
    "explanation": "AD/AB=2/5; similar-triangle areas have squared side ratio, 4/25."
  },
  {
    "id": 7,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "Two tangents from P touch a circle at A,B. ∠APB=60° and PA=6 cm. Find the radius.",
    "hindi": "P से वृत्त पर A,B पर स्पर्श रेखाएँ हैं। ∠APB=60° और PA=6 सेमी है। त्रिज्या क्या है?",
    "options": [
      "2√3 cm",
      "3 cm",
      "6√3 cm",
      "6 cm"
    ],
    "correct": 0,
    "source": "NCERT Mathematics 10 · Circles; Trigonometry",
    "explanation": "OP bisects the tangent angle; in right triangle OAP, r=6 tan30°=2√3."
  },
  {
    "id": 8,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "For an acute angle θ, tan θ=3/4. Find (1−cos θ)/(1+cos θ).",
    "hindi": "न्यून कोण θ के लिए tan θ=3/4 है। (1−cos θ)/(1+cos θ) क्या है?",
    "options": [
      "1/9",
      "1/5",
      "3/5",
      "9"
    ],
    "correct": 0,
    "source": "NCERT Mathematics 10 · Introduction to Trigonometry",
    "explanation": "cosθ=4/5, hence (1/5)/(9/5)=1/9."
  },
  {
    "id": 9,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "From a point 20√3 m from a tower, its top has elevation 30°. Find its height, ignoring observer height.",
    "hindi": "मीनार से 20√3 मीटर दूर बिंदु पर शीर्ष का उन्नयन कोण 30° है। प्रेक्षक की ऊँचाई शून्य मानें; मीनार की ऊँचाई क्या है?",
    "options": [
      "10 m",
      "20 m",
      "30 m",
      "60 m"
    ],
    "correct": 1,
    "source": "NCERT Mathematics 10 · Some Applications of Trigonometry",
    "explanation": "h=20√3 tan30°=20 m."
  },
  {
    "id": 10,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A sector of radius 21 cm subtends 120°. Using π=22/7, find its perimeter.",
    "hindi": "21 सेमी त्रिज्या वाले त्रिज्यखंड का कोण 120° है। π=22/7 लेकर उसका परिमाप ज्ञात करें।",
    "options": [
      "44 cm",
      "66 cm",
      "86 cm",
      "132 cm"
    ],
    "correct": 2,
    "source": "NCERT Mathematics 10 · Areas Related to Circles",
    "explanation": "Arc=(120/360)×2π×21=44; perimeter=44+42=86 cm."
  },
  {
    "id": 11,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "A solid sphere of radius 6 cm is melted into cones of radius 3 cm and height 4 cm. How many cones form?",
    "hindi": "6 सेमी त्रिज्या के ठोस गोले से 3 सेमी त्रिज्या और 4 सेमी ऊँचाई के शंकु बनते हैं। कितने शंकु बनेंगे?",
    "options": [
      "12",
      "18",
      "24",
      "36"
    ],
    "correct": 2,
    "source": "NCERT Mathematics 10 · Surface Areas and Volumes",
    "explanation": "Sphere volume=288π; cone volume=12π; ratio=24, assuming no material loss."
  },
  {
    "id": 12,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "Two fair dice are thrown. Find the probability that their sum is a prime number.",
    "hindi": "दो निष्पक्ष पासे फेंके जाते हैं। योग अभाज्य होने की प्रायिकता क्या है?",
    "options": [
      "1/3",
      "5/12",
      "1/2",
      "7/12"
    ],
    "correct": 1,
    "source": "NCERT Mathematics 10 · Probability",
    "explanation": "Prime sums 2,3,5,7,11 have 1+2+4+6+2=15 outcomes out of 36; 15/36=5/12."
  },
  {
    "id": 13,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "Values 10,20,30 have frequencies 2,x,3. Their mean is 22. Find x.",
    "hindi": "10,20,30 की आवृत्तियाँ 2,x,3 हैं। माध्य 22 है। x क्या है?",
    "options": [
      "0",
      "1",
      "2",
      "5"
    ],
    "correct": 0,
    "source": "NCERT Mathematics 10 · Statistics",
    "explanation": "(110+20x)/(5+x)=22 gives x=0; zero frequency is valid."
  },
  {
    "id": 14,
    "topic": "syllabus",
    "subject": "Science",
    "text": "6 Ω and 3 Ω resistors are in parallel across 12 V. Find the total power.",
    "hindi": "6 Ω और 3 Ω प्रतिरोध 12 V पर समांतर जुड़े हैं। कुल शक्ति क्या है?",
    "options": [
      "24 W",
      "36 W",
      "72 W",
      "108 W"
    ],
    "correct": 2,
    "source": "NCERT Science 10 · Electricity",
    "explanation": "Equivalent resistance=2 Ω; total power=V²/R=144/2=72 W."
  },
  {
    "id": 15,
    "topic": "syllabus",
    "subject": "Science",
    "text": "A wire is stretched to twice its length without changing its volume or resistivity. Its new resistance is:",
    "hindi": "तार को समान आयतन और प्रतिरोधकता पर दोगुना लंबा खींचा जाता है। नया प्रतिरोध क्या होगा?",
    "options": [
      "R/4",
      "R/2",
      "2R",
      "4R"
    ],
    "correct": 3,
    "source": "NCERT Science 10 · Electricity",
    "explanation": "Length doubles while area halves; R=ρL/A therefore becomes 4R."
  },
  {
    "id": 16,
    "topic": "syllabus",
    "subject": "Science",
    "text": "A +5 D lens and a −2 D lens are in contact. Find the combined focal length.",
    "hindi": "+5 D और −2 D लेंस संपर्क में हैं। संयुक्त फोकस दूरी क्या है?",
    "options": [
      "+1/3 m",
      "−1/3 m",
      "+3 m",
      "+1/7 m"
    ],
    "correct": 0,
    "source": "NCERT Science 10 · Light — Refraction; Power of a Lens",
    "explanation": "P=5−2=3 D; f=1/P=+1/3 m for thin lenses in contact."
  },
  {
    "id": 17,
    "topic": "syllabus",
    "subject": "Science",
    "text": "An object is 30 cm in front of a concave mirror of focal length 15 cm. What image forms?",
    "hindi": "15 सेमी फोकस दूरी के अवतल दर्पण से 30 सेमी आगे वस्तु है। प्रतिबिंब कैसा होगा?",
    "options": [
      "Virtual, enlarged / आभासी, बड़ा",
      "Real, inverted, same size / वास्तविक, उलटा, समान आकार",
      "Real, erect / वास्तविक, सीधा",
      "At infinity / अनंत पर"
    ],
    "correct": 1,
    "source": "NCERT Science 10 · Light — Reflection",
    "explanation": "The object is at centre of curvature, 2f; image is also at 2f, real, inverted and equal in size."
  },
  {
    "id": 18,
    "topic": "syllabus",
    "subject": "Science",
    "text": "An ideal 220 V heater uses 1 kW. If connected to 110 V with unchanged resistance, its power is:",
    "hindi": "220 V पर 1 kW का आदर्श हीटर अपरिवर्तित प्रतिरोध पर 110 V से जोड़ा जाए तो शक्ति क्या होगी?",
    "options": [
      "125 W",
      "250 W",
      "500 W",
      "1000 W"
    ],
    "correct": 1,
    "source": "NCERT Science 10 · Electricity",
    "explanation": "At fixed resistance P∝V²; halving voltage quarters power to 250 W."
  },
  {
    "id": 19,
    "topic": "syllabus",
    "subject": "Science",
    "text": "In Zn + CuSO₄ → ZnSO₄ + Cu, which statement correctly explains the redox process?",
    "hindi": "Zn + CuSO₄ → ZnSO₄ + Cu में ऑक्सीकरण-अपचयन का सही कथन क्या है?",
    "options": [
      "Zn gains electrons / Zn इलेक्ट्रॉन लेता है",
      "Cu²⁺ loses electrons / Cu²⁺ इलेक्ट्रॉन छोड़ता है",
      "Zn loses electrons; Cu²⁺ gains them / Zn इलेक्ट्रॉन छोड़ता है; Cu²⁺ लेता है",
      "Neither changes / किसी में परिवर्तन नहीं"
    ],
    "correct": 2,
    "source": "NCERT Science 10 · Chemical Reactions and Equations",
    "explanation": "Zn→Zn²⁺+2e⁻ is oxidation; Cu²⁺+2e⁻→Cu is reduction."
  },
  {
    "id": 20,
    "topic": "syllabus",
    "subject": "Science",
    "text": "Two equal-volume solutions have pH 3 and pH 5. Before mixing, their H⁺ concentration ratio is:",
    "hindi": "समान आयतन वाले दो विलयनों का pH 3 और 5 है। मिलाने से पहले उनकी H⁺ सांद्रताओं का अनुपात क्या है?",
    "options": [
      "2:1",
      "10:1",
      "100:1",
      "1:100"
    ],
    "correct": 2,
    "source": "NCERT Science 10 · Acids, Bases and Salts",
    "explanation": "pH=−log₁₀[H⁺]; 10⁻³/10⁻⁵=100, so ratio is 100:1."
  },
  {
    "id": 21,
    "topic": "syllabus",
    "subject": "Science",
    "text": "An element with electron configuration 2,8,2 reacts with chlorine. Which formula follows?",
    "hindi": "2,8,2 इलेक्ट्रॉन विन्यास वाला तत्व क्लोरीन से अभिक्रिया करता है। सही सूत्र क्या है?",
    "options": [
      "MCl",
      "MCl₂",
      "M₂Cl",
      "MCl₃"
    ],
    "correct": 1,
    "source": "NCERT Science 10 · Metals and Non-metals",
    "explanation": "The element loses two electrons to form M²⁺; two Cl⁻ ions balance it, giving MCl₂."
  },
  {
    "id": 22,
    "topic": "syllabus",
    "subject": "Science",
    "text": "Why does the left ventricle have a thicker muscular wall than the right ventricle?",
    "hindi": "बाएँ निलय की पेशीय भित्ति दाएँ निलय से मोटी क्यों होती है?",
    "options": [
      "It pumps only to lungs / केवल फेफड़ों में पंप करता है",
      "It stores bile / पित्त रखता है",
      "It pumps blood through the systemic circuit / पूरे शरीर में रक्त पंप करता है",
      "It receives only venous blood / केवल शिरापरक रक्त लेता है"
    ],
    "correct": 2,
    "source": "NCERT Science 10 · Life Processes",
    "explanation": "Systemic circulation needs higher pressure than the pulmonary circuit, requiring a thicker left-ventricular wall."
  },
  {
    "id": 23,
    "topic": "syllabus",
    "subject": "Science",
    "text": "In a monohybrid cross Tt×Tt, T is completely dominant. Among tall offspring, what fraction are heterozygous?",
    "hindi": "Tt×Tt संकरण में T पूर्ण प्रभावी है। लंबे पौधों में विषमयुग्मजी का अनुपात क्या है?",
    "options": [
      "1/4",
      "1/2",
      "2/3",
      "3/4"
    ],
    "correct": 2,
    "source": "NCERT Science 10 · Heredity",
    "explanation": "Offspring TT:Tt:tt=1:2:1; among the three tall portions, two are Tt, hence 2/3."
  },
  {
    "id": 24,
    "topic": "syllabus",
    "subject": "Science",
    "text": "A food chain has plants→insects→frogs→snakes. Plants contain 10,000 J. At 10% transfer per level, snakes receive:",
    "hindi": "खाद्य शृंखला पौधे→कीट→मेंढक→साँप है। पौधों में 10,000 J ऊर्जा है। हर स्तर पर 10% हस्तांतरण हो तो साँपों को कितनी ऊर्जा मिलेगी?",
    "options": [
      "10 J",
      "100 J",
      "1000 J",
      "1 J"
    ],
    "correct": 0,
    "source": "NCERT Science 10 · Our Environment",
    "explanation": "Three transfers: 10,000→1,000→100→10 J."
  },
  {
    "id": 25,
    "topic": "syllabus",
    "subject": "Science",
    "text": "A shoot bends towards light because auxin:",
    "hindi": "प्ररोह प्रकाश की ओर इसलिए मुड़ता है क्योंकि ऑक्सिन:",
    "options": [
      "Accumulates on the lit side / प्रकाशित भाग में जमा होता है",
      "Promotes elongation on the shaded side / छायायुक्त भाग में अधिक लंबाई बढ़ाता है",
      "Stops all growth / वृद्धि रोकता है",
      "Destroys chlorophyll / क्लोरोफिल नष्ट करता है"
    ],
    "correct": 1,
    "source": "NCERT Science 10 · Control and Coordination",
    "explanation": "Auxin accumulates on the shaded side of a shoot, increasing cell elongation there and bending it towards light."
  },
  {
    "id": 26,
    "topic": "syllabus",
    "subject": "Science",
    "text": "A coil and magnet are stationary relative to each other. Which change induces a current in a closed coil?",
    "hindi": "कुंडली और चुंबक एक-दूसरे के सापेक्ष स्थिर हैं। बंद कुंडली में किस परिवर्तन से प्रेरित धारा बनेगी?",
    "options": [
      "Keeping flux constant / फ्लक्स स्थिर रखना",
      "Moving the magnet into the coil / चुंबक कुंडली में ले जाना",
      "Changing wire colour / तार का रंग बदलना",
      "Increasing constant magnet mass only / केवल स्थिर चुंबक का द्रव्यमान बढ़ाना"
    ],
    "correct": 1,
    "source": "NCERT Science 10 · Magnetic Effects of Electric Current",
    "explanation": "Relative motion changes magnetic flux through the coil and induces current; constant flux does not."
  },
  {
    "id": 27,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Which Chola ruler commissioned the Brihadisvara Temple at Thanjavur?",
    "hindi": "तंजावुर के बृहदीश्वर मंदिर का निर्माण किस चोल शासक ने करवाया?",
    "options": [
      "Rajaraja I / राजराज प्रथम",
      "Rajendra I / राजेंद्र प्रथम",
      "Ashoka / अशोक",
      "Harsha / हर्ष"
    ],
    "correct": 0,
    "source": "UNESCO World Heritage Centre · Great Living Chola Temples",
    "explanation": "Rajaraja I commissioned the Thanjavur temple, completed in 1010 CE."
  },
  {
    "id": 28,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Aryabhata’s Aryabhatiya is associated primarily with which fields?",
    "hindi": "आर्यभट का आर्यभटीय मुख्यतः किन विषयों से जुड़ा है?",
    "options": [
      "Law and sculpture / विधि और मूर्तिकला",
      "Mathematics and astronomy / गणित और खगोलशास्त्र",
      "Medicine and botany / चिकित्सा और वनस्पति",
      "Music and drama / संगीत और नाटक"
    ],
    "correct": 1,
    "source": "Indian National Science Academy · History of Astronomy in India; Aryabhatiya",
    "explanation": "The Aryabhatiya (499 CE) treats mathematics and mathematical astronomy."
  },
  {
    "id": 29,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Which feature distinguishes Dholavira’s urban engineering?",
    "hindi": "धोलावीरा के नगर अभियांत्रिकी की विशिष्ट विशेषता क्या है?",
    "options": [
      "Underground railway / भूमिगत रेल",
      "Water reservoirs and management / जलाशय और जल प्रबंधन",
      "Steel skyscrapers / इस्पात गगनचुंबी भवन",
      "Electric lighting / विद्युत प्रकाश"
    ],
    "correct": 1,
    "source": "UNESCO World Heritage Centre · Dholavira: a Harappan City",
    "explanation": "Dholavira is noted for sophisticated water storage, reservoirs and management in an arid setting."
  },
  {
    "id": 30,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Which ancient institution in Bihar became a major centre of Buddhist scholarship?",
    "hindi": "बिहार की कौन-सी प्राचीन संस्था बौद्ध अध्ययन का बड़ा केंद्र बनी?",
    "options": [
      "Nalanda Mahavihara / नालंदा महाविहार",
      "Lothal / लोथल",
      "Dholavira / धोलावीरा",
      "Hampi / हम्पी"
    ],
    "correct": 0,
    "source": "UNESCO World Heritage Centre · Archaeological Site of Nalanda Mahavihara",
    "explanation": "Nalanda was a major monastic and scholarly institution in Bihar."
  },
  {
    "id": 31,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Shivaji Maharaj’s coronation in 1674 took place at which fort?",
    "hindi": "1674 में शिवाजी महाराज का राज्याभिषेक किस दुर्ग में हुआ?",
    "options": [
      "Sinhagad / सिंहगढ़",
      "Raigad / रायगढ़",
      "Pratapgad / प्रतापगढ़",
      "Purandar / पुरंदर"
    ],
    "correct": 1,
    "source": "Maharashtra State Gazetteers · Raigad District · History",
    "explanation": "The coronation was held at Raigad in 1674."
  },
  {
    "id": 32,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "The long-standing corrosion resistance of Delhi’s ancient iron pillar is linked to:",
    "hindi": "दिल्ली के प्राचीन लौह स्तंभ का दीर्घकालीन संक्षारण प्रतिरोध किससे जुड़ा है?",
    "options": [
      "A protective surface film and iron composition / सुरक्षात्मक सतही परत और लौह संरचना",
      "Pure gold construction / शुद्ध स्वर्ण निर्माण",
      "Electric refrigeration / विद्युत शीतलन",
      "Plastic coating by its builders / निर्माताओं की प्लास्टिक परत"
    ],
    "correct": 0,
    "source": "R. Balasubramaniam · On the corrosion resistance of the Delhi iron pillar · Corrosion Science 42 (2000)",
    "explanation": "Its phosphorus-rich wrought iron and protective passive surface film contribute to corrosion resistance."
  },
  {
    "id": 33,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Which inscription type is a key source for Ashoka’s dhamma and public instructions?",
    "hindi": "अशोक के धम्म और सार्वजनिक निर्देशों का प्रमुख स्रोत किस प्रकार के अभिलेख हैं?",
    "options": [
      "Rock and pillar edicts / शिलालेख और स्तंभलेख",
      "Printed newspapers / मुद्रित समाचारपत्र",
      "Radio transcripts / रेडियो प्रतिलेख",
      "Modern passports / आधुनिक पासपोर्ट"
    ],
    "correct": 0,
    "source": "NCERT History 12 · Themes in Indian History I · Kings, Farmers and Towns",
    "explanation": "Ashoka issued inscriptions on rocks and pillars that communicate dhamma and royal instructions."
  },
  {
    "id": 34,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Which article of India’s Constitution abolishes untouchability?",
    "hindi": "भारतीय संविधान का कौन-सा अनुच्छेद अस्पृश्यता समाप्त करता है?",
    "options": [
      "14",
      "17",
      "19",
      "21"
    ],
    "correct": 1,
    "source": "Constitution of India · Article 17",
    "explanation": "Article 17 abolishes untouchability and forbids its practice in any form."
  },
  {
    "id": 35,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Which schedule contains the Union, State and Concurrent Lists?",
    "hindi": "संघ, राज्य और समवर्ती सूचियाँ किस अनुसूची में हैं?",
    "options": [
      "Fifth / पाँचवीं",
      "Sixth / छठी",
      "Seventh / सातवीं",
      "Eighth / आठवीं"
    ],
    "correct": 2,
    "source": "Constitution of India · Seventh Schedule",
    "explanation": "The Seventh Schedule distributes legislative subjects across the three lists."
  },
  {
    "id": 36,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Fundamental Duties were inserted by which constitutional amendment?",
    "hindi": "मौलिक कर्तव्य किस संविधान संशोधन से जोड़े गए?",
    "options": [
      "24th / 24वाँ",
      "42nd / 42वाँ",
      "44th / 44वाँ",
      "73rd / 73वाँ"
    ],
    "correct": 1,
    "source": "Constitution (Forty-second Amendment) Act, 1976 · Section 11",
    "explanation": "The 42nd Amendment inserted Part IVA and Article 51A."
  },
  {
    "id": 37,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Who is the ex officio Chairperson of the Rajya Sabha?",
    "hindi": "राज्यसभा का पदेन सभापति कौन होता है?",
    "options": [
      "President / राष्ट्रपति",
      "Vice-President / उपराष्ट्रपति",
      "Prime Minister / प्रधानमंत्री",
      "Chief Justice / मुख्य न्यायाधीश"
    ],
    "correct": 1,
    "source": "Constitution of India · Article 64",
    "explanation": "Article 64 makes the Vice-President ex officio Chairman of the Council of States."
  },
  {
    "id": 38,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Which institution issues Indian banknotes, other than the one-rupee note?",
    "hindi": "एक रुपये के नोट को छोड़कर भारतीय बैंकनोट कौन जारी करता है?",
    "options": [
      "Reserve Bank of India / भारतीय रिज़र्व बैंक",
      "Election Commission / निर्वाचन आयोग",
      "SEBI / सेबी",
      "NITI Aayog / नीति आयोग"
    ],
    "correct": 0,
    "source": "Reserve Bank of India · FAQs on Indian Currency",
    "explanation": "RBI issues banknotes; the one-rupee note is issued by the Government of India."
  },
  {
    "id": 39,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "The SI base unit of amount of substance is:",
    "hindi": "पदार्थ की मात्रा की SI मूल इकाई क्या है?",
    "options": [
      "Mole / मोल",
      "Kilogram / किलोग्राम",
      "Kelvin / केल्विन",
      "Candela / कैंडेला"
    ],
    "correct": 0,
    "source": "BIPM · The International System of Units (SI Brochure) · Base units",
    "explanation": "The mole (mol) is the SI base unit for amount of substance."
  },
  {
    "id": 40,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Which constitutional body supervises elections to Parliament and state legislatures?",
    "hindi": "संसद और राज्य विधानमंडलों के चुनाव का अधीक्षण कौन-सा संवैधानिक निकाय करता है?",
    "options": [
      "Finance Commission / वित्त आयोग",
      "Election Commission of India / भारत निर्वाचन आयोग",
      "CAG / नियंत्रक-महालेखापरीक्षक",
      "UPSC / संघ लोक सेवा आयोग"
    ],
    "correct": 1,
    "source": "Constitution of India · Article 324",
    "explanation": "Article 324 vests superintendence, direction and control of these elections in the Election Commission."
  },
  {
    "id": 41,
    "topic": "world-history",
    "subject": "World History",
    "text": "The storming of the Bastille in 1789 is associated with which revolution?",
    "hindi": "1789 में बास्तील पर आक्रमण किस क्रांति से जुड़ा है?",
    "options": [
      "French / फ्रांसीसी",
      "Russian / रूसी",
      "Industrial / औद्योगिक",
      "Chinese / चीनी"
    ],
    "correct": 0,
    "source": "NCERT History 9 · India and the Contemporary World I · The French Revolution",
    "explanation": "The Bastille was stormed on 14 July 1789 during the French Revolution."
  },
  {
    "id": 42,
    "topic": "world-history",
    "subject": "World History",
    "text": "The Industrial Revolution first developed on a large scale in which country?",
    "hindi": "औद्योगिक क्रांति का बड़े पैमाने पर आरंभ किस देश में हुआ?",
    "options": [
      "Britain / ब्रिटेन",
      "Japan / जापान",
      "Brazil / ब्राज़ील",
      "Russia / रूस"
    ],
    "correct": 0,
    "source": "NCERT History 11 · Themes in World History · The Industrial Revolution",
    "explanation": "Britain saw the early large-scale industrial transformation beginning in the eighteenth century."
  },
  {
    "id": 43,
    "topic": "world-history",
    "subject": "World History",
    "text": "Which treaty imposed the main post-World War I peace terms on Germany in 1919?",
    "hindi": "1919 में प्रथम विश्व युद्ध के बाद जर्मनी पर प्रमुख शांति शर्तें किस संधि से लगीं?",
    "options": [
      "Versailles / वर्साय",
      "Tordesillas / टॉर्डेसिलास",
      "Paris 1856 / पेरिस 1856",
      "Brest-Litovsk / ब्रेस्ट-लिटोव्स्क"
    ],
    "correct": 0,
    "source": "NCERT History 9 · Nazism and the Rise of Hitler · Treaty of Versailles",
    "explanation": "The Treaty of Versailles, signed in June 1919, imposed the principal peace terms on Germany."
  },
  {
    "id": 44,
    "topic": "indian-geography",
    "subject": "Indian Geography",
    "text": "India’s standard meridian, 82°30′ E, passes through which Uttar Pradesh location?",
    "hindi": "भारत की मानक मध्याह्न रेखा 82°30′ पूर्व उत्तर प्रदेश के किस स्थान से गुजरती है?",
    "options": [
      "Mirzapur / मिर्ज़ापुर",
      "Agra / आगरा",
      "Meerut / मेरठ",
      "Saharanpur / सहारनपुर"
    ],
    "correct": 0,
    "source": "NCERT Geography 9 · Contemporary India I · India — Size and Location",
    "explanation": "The standard meridian passes through Mirzapur and defines Indian Standard Time."
  },
  {
    "id": 45,
    "topic": "indian-geography",
    "subject": "Indian Geography",
    "text": "Why does the Deccan Plateau region east of the Western Ghats receive less southwest-monsoon rain?",
    "hindi": "पश्चिमी घाट के पूर्व का दक्कन क्षेत्र दक्षिण-पश्चिम मानसून में कम वर्षा क्यों पाता है?",
    "options": [
      "Rain-shadow effect / वर्षा-छाया प्रभाव",
      "Polar winds / ध्रुवीय पवनें",
      "Permanent snow / स्थायी हिम",
      "Absence of sunlight / सूर्यप्रकाश का अभाव"
    ],
    "correct": 0,
    "source": "NCERT Geography 9 · Contemporary India I · Climate",
    "explanation": "Moist winds rise and rain on the windward Western Ghats; descending leeward air creates a rain shadow."
  },
  {
    "id": 46,
    "topic": "freedom-fighters",
    "subject": "Freedom Fighters",
    "text": "Who led the Rani of Jhansi Regiment of the Indian National Army?",
    "hindi": "आज़ाद हिंद फ़ौज की रानी झाँसी रेजिमेंट का नेतृत्व किसने किया?",
    "options": [
      "Lakshmi Sahgal / लक्ष्मी सहगल",
      "Sarojini Naidu / सरोजिनी नायडू",
      "Usha Mehta / उषा मेहता",
      "Annie Besant / एनी बेसेंट"
    ],
    "correct": 0,
    "source": "Government of India · Azadi Ka Amrit Mahotsav · Captain Lakshmi Sahgal",
    "explanation": "Captain Lakshmi Sahgal led the women’s Rani of Jhansi Regiment of the INA."
  },
  {
    "id": 47,
    "topic": "freedom-fighters",
    "subject": "Freedom Fighters",
    "text": "Which revolutionary is closely associated with the Kakori train action and was executed in 1927?",
    "hindi": "काकोरी ट्रेन कार्रवाई से जुड़े किस क्रांतिकारी को 1927 में फाँसी दी गई?",
    "options": [
      "Ram Prasad Bismil / राम प्रसाद बिस्मिल",
      "Gopal Krishna Gokhale / गोपाल कृष्ण गोखले",
      "Dadabhai Naoroji / दादाभाई नौरोजी",
      "Bipin Chandra Pal / बिपिन चंद्र पाल"
    ],
    "correct": 0,
    "source": "Government of India · Azadi Ka Amrit Mahotsav · Ram Prasad Bismil",
    "explanation": "Bismil participated in the 1925 Kakori action and was executed in December 1927."
  },
  {
    "id": 48,
    "topic": "freedom-fighters",
    "subject": "Freedom Fighters",
    "text": "During the Quit India Movement, Usha Mehta is remembered for organising:",
    "hindi": "भारत छोड़ो आंदोलन में उषा मेहता किसके संचालन के लिए याद की जाती हैं?",
    "options": [
      "Underground Congress Radio / गुप्त कांग्रेस रेडियो",
      "A colonial tax office / औपनिवेशिक कर कार्यालय",
      "The Simon Commission / साइमन कमीशन",
      "The East India Company / ईस्ट इंडिया कंपनी"
    ],
    "correct": 0,
    "source": "Government of India · Azadi Ka Amrit Mahotsav · Usha Mehta",
    "explanation": "Usha Mehta helped organise underground Congress Radio in 1942 to broadcast during the movement."
  },
  {
    "id": 49,
    "topic": "indian-forces",
    "subject": "Indian Armed Forces",
    "text": "Army Day on 15 January commemorates K. M. Cariappa becoming:",
    "hindi": "15 जनवरी का थल सेना दिवस के. एम. करिअप्पा के किस पद ग्रहण की स्मृति में है?",
    "options": [
      "First Indian Commander-in-Chief of the Indian Army / भारतीय थल सेना के पहले भारतीय कमांडर-इन-चीफ",
      "First naval chief / प्रथम नौसेना प्रमुख",
      "First air chief / प्रथम वायुसेना प्रमुख",
      "First President / प्रथम राष्ट्रपति"
    ],
    "correct": 0,
    "source": "Ministry of Defence / PIB · Army Day · 15 January 1949",
    "explanation": "Cariappa took over as the first Indian Commander-in-Chief of the Indian Army on 15 January 1949."
  },
  {
    "id": 50,
    "topic": "indian-forces",
    "subject": "Indian Armed Forces",
    "text": "Which service commissioned INS Vikrant, India’s first indigenously built aircraft carrier, in 2022?",
    "hindi": "2022 में भारत के पहले स्वदेश निर्मित विमानवाहक पोत INS विक्रांत को किस सेना में शामिल किया गया?",
    "options": [
      "Indian Army / भारतीय थल सेना",
      "Indian Navy / भारतीय नौसेना",
      "Indian Air Force / भारतीय वायुसेना",
      "Border Security Force / सीमा सुरक्षा बल"
    ],
    "correct": 1,
    "source": "Ministry of Defence / PIB · Commissioning of INS Vikrant · 2 September 2022",
    "explanation": "INS Vikrant was commissioned into the Indian Navy on 2 September 2022."
  },
  {
    "id": 51,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "The Great Stupa at Sanchi was originally commissioned under which Mauryan ruler?",
    "hindi": "साँची का महान स्तूप मूल रूप से किस मौर्य शासक के शासन में बनवाया गया था?",
    "options": [
      "Ashoka / अशोक",
      "Chandragupta II / चंद्रगुप्त द्वितीय",
      "Harshavardhana / हर्षवर्धन",
      "Kanishka / कनिष्क"
    ],
    "correct": 0,
    "source": "Archaeological Survey of India · Sanchi monuments · Mauryan origin under Ashoka",
    "explanation": "The original Sanchi stupa is associated with Emperor Ashoka in the third century BCE; later dynasties expanded it."
  },
  {
    "id": 52,
    "topic": "indian-history",
    "subject": "Indian History",
    "text": "Which Chola ruler built the Brihadisvara temple at Thanjavur?",
    "hindi": "तंजौर का बृहदीश्वर मंदिर किस चोल शासक ने बनवाया था?",
    "options": [
      "Rajaraja Chola I / प्रथम राजराज चोल",
      "Rajendra Chola II / द्वितीय राजेंद्र चोल",
      "Parantaka II / द्वितीय परान्तक",
      "Kulottunga III / तृतीय कुलोतुंग"
    ],
    "correct": 0,
    "source": "UNESCO World Heritage Centre · Great Living Chola Temples · Brihadisvara, Thanjavur",
    "explanation": "Rajaraja Chola I commissioned the Brihadisvara temple, completed in 1010 CE."
  },
  {
    "id": 53,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Directive Principles of State Policy are contained in which part of the Constitution of India?",
    "hindi": "भारत के संविधान के किस भाग में राज्य के नीति निर्देशक सिद्धांत हैं?",
    "options": [
      "Part II / भाग II",
      "Part III / भाग III",
      "Part IV / भाग IV",
      "Part VI / भाग VI"
    ],
    "correct": 2,
    "source": "Legislative Department, Government of India · Constitution of India · Part IV",
    "explanation": "Articles 36 to 51 in Part IV contain the Directive Principles of State Policy."
  },
  {
    "id": 54,
    "topic": "gk",
    "subject": "General Knowledge",
    "text": "Through which medium can sound not travel?",
    "hindi": "ध्वनि किस माध्यम से नहीं चल सकती?",
    "options": [
      "Water / जल",
      "Steel / इस्पात",
      "Air / वायु",
      "Vacuum / निर्वात"
    ],
    "correct": 3,
    "source": "NCERT Science · Sound · propagation requires a material medium",
    "explanation": "Sound is a mechanical wave and needs particles of a medium; a vacuum has no such particles."
  },
  {
    "id": 55,
    "topic": "syllabus",
    "subject": "Mathematics",
    "text": "For an AP, Sₙ = 3n² + 2n. Without finding the first term, determine its 10th term.",
    "hindi": "किसी AP के लिए Sₙ = 3n² + 2n है। प्रथम पद निकाले बिना इसका 10वाँ पद ज्ञात करें।",
    "options": ["57", "59", "61", "63"],
    "correct": 1,
    "source": "NCERT Mathematics 10 · Arithmetic Progressions · aₙ = Sₙ − Sₙ₋₁",
    "explanation": "a₁₀=S₁₀−S₉=320−261=59; equivalently aₙ=6n−1."
  },
  {
    "id": 56,
    "topic": "syllabus",
    "subject": "Science",
    "text": "An object is placed at 2F of a thin convex lens. What is the linear magnification of the image?",
    "hindi": "पतले उत्तल लेंस के 2F पर कोई वस्तु रखी है। बने प्रतिबिंब का रैखिक आवर्धन क्या है?",
    "options": ["+1", "−1", "+2", "0"],
    "correct": 1,
    "source": "NCERT Science 10 · Light — Reflection and Refraction · convex lens at 2F",
    "explanation": "The image forms at 2F on the other side, is real, inverted and equally sized, so m=−v/u=−1."
  },
  {
    "id": 57,
    "topic": "world-history",
    "subject": "World History",
    "text": "Johannes Gutenberg is associated with which fifteenth-century European innovation?",
    "hindi": "योहानेस गुटेनबर्ग पंद्रहवीं सदी के यूरोप में किस नवाचार से जुड़े हैं?",
    "options": [
      "Mechanical movable-type printing / यांत्रिक चल-अक्षर मुद्रण",
      "Steam locomotive / भाप रेल इंजन",
      "Electric telegraph / विद्युत तार",
      "Spinning jenny / स्पिनिंग जेनी"
    ],
    "correct": 0,
    "source": "Encyclopaedia Britannica · Johannes Gutenberg · movable-type printing in Europe",
    "explanation": "Gutenberg developed a practical movable-type printing system in mid-fifteenth-century Europe."
  },
  {
    "id": 58,
    "topic": "world-history",
    "subject": "World History",
    "text": "The Declaration of the Rights of Man and of the Citizen was adopted during which revolution?",
    "hindi": "‘मानव और नागरिक अधिकारों की घोषणा’ किस क्रांति के दौरान अपनाई गई थी?",
    "options": [
      "American Revolution / अमेरिकी क्रांति",
      "French Revolution / फ्रांसीसी क्रांति",
      "Russian Revolution / रूसी क्रांति",
      "Industrial Revolution / औद्योगिक क्रांति"
    ],
    "correct": 1,
    "source": "Encyclopaedia Britannica · Declaration of the Rights of Man and of the Citizen · 1789",
    "explanation": "The French National Constituent Assembly adopted the declaration in August 1789."
  },
  {
    "id": 59,
    "topic": "indian-geography",
    "subject": "Indian Geography",
    "text": "Across how many Indian states does the Tropic of Cancer pass?",
    "hindi": "कर्क रेखा भारत के कितने राज्यों से होकर गुजरती है?",
    "options": ["6", "7", "8", "9"],
    "correct": 2,
    "source": "NCERT Geography · India — Location · Tropic of Cancer through eight states",
    "explanation": "It crosses Gujarat, Rajasthan, Madhya Pradesh, Chhattisgarh, Jharkhand, West Bengal, Tripura and Mizoram."
  },
  {
    "id": 60,
    "topic": "indian-geography",
    "subject": "Indian Geography",
    "text": "The Brahmaputra enters India from Tibet through which present-day state?",
    "hindi": "ब्रह्मपुत्र तिब्बत से भारत में किस वर्तमान राज्य के रास्ते प्रवेश करती है?",
    "options": [
      "Sikkim / सिक्किम",
      "Arunachal Pradesh / अरुणाचल प्रदेश",
      "Assam / असम",
      "Nagaland / नागालैंड"
    ],
    "correct": 1,
    "source": "India-WRIS · Brahmaputra basin · river course through Arunachal Pradesh",
    "explanation": "The Siang/Dihang enters Arunachal Pradesh before flowing into Assam as the Brahmaputra."
  },
  {
    "id": 61,
    "topic": "freedom-fighters",
    "subject": "Freedom Fighters",
    "text": "Rani Lakshmibai led resistance in 1857 from which city?",
    "hindi": "रानी लक्ष्मीबाई ने 1857 में किस नगर से प्रतिरोध का नेतृत्व किया था?",
    "options": [
      "Jhansi / झाँसी",
      "Gwalior / ग्वालियर",
      "Kanpur / कानपुर",
      "Lucknow / लखनऊ"
    ],
    "correct": 0,
    "source": "Ministry of Culture, Government of India · Rani Lakshmibai · Jhansi, 1857",
    "explanation": "Rani Lakshmibai ruled Jhansi and led armed resistance there during the uprising of 1857."
  },
  {
    "id": 62,
    "topic": "freedom-fighters",
    "subject": "Freedom Fighters",
    "text": "Who gave the call ‘Delhi Chalo’ while leading the Indian National Army?",
    "hindi": "भारतीय राष्ट्रीय सेना का नेतृत्व करते हुए ‘दिल्ली चलो’ का आह्वान किसने किया था?",
    "options": [
      "Bhagat Singh / भगत सिंह",
      "Subhas Chandra Bose / सुभाष चंद्र बोस",
      "Lala Lajpat Rai / लाला लाजपत राय",
      "Bal Gangadhar Tilak / बाल गंगाधर तिलक"
    ],
    "correct": 1,
    "source": "Ministry of Culture / Azadi Ka Amrit Mahotsav · Subhas Chandra Bose and the INA",
    "explanation": "Subhas Chandra Bose gave the ‘Delhi Chalo’ call while leading the Indian National Army."
  },
  {
    "id": 63,
    "topic": "indian-forces",
    "subject": "Indian Armed Forces",
    "text": "Indian Air Force Day is observed annually on which date?",
    "hindi": "भारतीय वायु सेना दिवस प्रति वर्ष किस तिथि को मनाया जाता है?",
    "options": [
      "4 December / 4 दिसंबर",
      "15 January / 15 जनवरी",
      "8 October / 8 अक्टूबर",
      "1 April / 1 अप्रैल"
    ],
    "correct": 2,
    "source": "Indian Air Force, Ministry of Defence · Air Force Day · 8 October",
    "explanation": "Air Force Day marks the formal establishment of the Indian Air Force on 8 October 1932."
  },
  {
    "id": 64,
    "topic": "indian-forces",
    "subject": "Indian Armed Forces",
    "text": "Where is the National Defence Academy located?",
    "hindi": "राष्ट्रीय रक्षा अकादमी कहाँ स्थित है?",
    "options": [
      "Dehradun / देहरादून",
      "Khadakwasla, Pune / खड़कवासला, पुणे",
      "Wellington, Nilgiris / वेलिंगटन, नीलगिरि",
      "Secunderabad / सिकंदराबाद"
    ],
    "correct": 1,
    "source": "National Defence Academy official portal · Khadakwasla, Pune",
    "explanation": "The National Defence Academy is at Khadakwasla near Pune, Maharashtra."
  }
];
function shuffle<T>(items:T[],random:()=>number):T[] {
 const result=[...items];
 for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));const a=result[i];const b=result[j];if(a!==undefined&&b!==undefined){result[i]=b;result[j]=a;}}
 return result;
}
export function shuffleQuestions(random:()=>number=Math.random):Question[]{
 const selected=paperBlueprint.flatMap(section=>shuffle(practiceQuestions.filter(question=>question.topic===section.topic),random).slice(0,section.count));
 return shuffle(selected.map(question=>{const options=shuffle(question.options.map((text,index)=>({text,index})),random);return {...question,options:options.map(option=>option.text),correct:options.findIndex(option=>option.index===question.correct)};}),random);
}
