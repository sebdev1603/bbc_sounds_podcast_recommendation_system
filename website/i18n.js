/* English and Welsh (Cymraeg) UI translation module ported from gui_parts/i18n.py */
(() => {
  let currentLanguage = "en";

  const TRANSLATIONS_CY = {
    "HOME": "HAFAN",
    "GENRES": "GENRES",
    "FOR YOU": "I CHI",
    "FAVOURITES": "FFEFRYNNAU",
    "DOWNLOADS": "LAWRLWYTHIADAU",
    "HISTORY": "HANES",
    "RATINGS": "SGORIAU",
    "REPORT": "ADRODDIAD",
    "SETTINGS": "GOSODIADAU",
    "PROFILE": "PROFFIL",
    "Sign out": "Allgofnodi",
    "Search programmes...": "Chwilio rhaglenni...",
    "Search...": "Chwilio...",
    "‹ Previous": "‹ Blaenorol",
    "Next ›": "Nesaf ›",
    "Details": "Manylion",
    "View details": "Gweld manylion",
    "Remove": "Tynnu",
    "Dismiss": "Cau",
    "Cancel": "Canslo",
    "Clear": "Clirio",
    "▶  Play": "▶  Chwarae",
    "▶  Listen": "▶  Gwrando",
    "Listen now": "Gwrando nawr",
    "▶  Listen now": "▶  Gwrando nawr",
    "▶  Listen again": "▶  Gwrando eto",
    "No more results": "Dim mwy o ganlyniadau",
    "No programmes to show yet": "Dim rhaglenni i'w dangos eto",
    "Try another search, or explore all programmes.": "Rhowch gynnig ar chwiliad arall, neu archwiliwch yr holl raglenni.",

    "Good to have you back!": "Braf eich cael yn ôl!",
    "Settle in and find something worth listening to.": "Ymlaciwch a dewch o hyd i rywbeth werth gwrando arno.",
    "programmes in your history": "o raglenni yn eich hanes",
    "favourites saved": "o ffefrynnau wedi'u cadw",
    "ratings given": "o sgoriau wedi'u rhoi",
    "YOUR LISTENING, SUMMARISED": "EICH GWRANDO, WEDI'I GRYNHOI",
    "See your plays, most-listened programme and average rating.": "Gweld eich gwrandawiadau, eich hoff raglen a'ch sgôr gyfartalog.",
    "Generate listening report": "Creu adroddiad gwrando",
    "Find your next favourite listen": "Dewch o hyd i'ch hoff raglen nesaf",
    "Search thousands of programmes and explore by genre.": "Chwiliwch filoedd o raglenni ac archwiliwch yn ôl genre.",
    "Explore programmes  →": "Archwilio rhaglenni  →",
    "Explore programmes": "Archwilio rhaglenni",
    "Find a programme": "Dod o hyd i raglen",
    "Made for you": "Wedi'i wneud i chi",
    "A match for your favourite genres and episode length.": "Yn cyfateb i'ch hoff genres a hyd penodau.",
    "See all": "Gweld y cyfan",
    "Pick up where you left off": "Parhewch lle gwnaethoch chi adael",
    "Your most played programmes.": "Eich rhaglenni a chwaraewyd fwyaf.",
    "Explore the catalogue": "Archwilio'r catalog",
    "Listening history": "Hanes gwrando",
    "Make recommendations personal": "Gwnewch argymhellion yn bersonol",
    "Tell us what you like": "Dywedwch wrthym beth rydych yn ei hoffi",
    "Choose a few genres and your preferred episode length to get tailored picks.": "Dewiswch ychydig o genres a'ch hyd penodau am argymhellion personol.",
    "Choose your genres  →": "Dewiswch eich genres  →",

    "Browse genres": "Pori genres",
    "Choose a genre below, or use the search bar above.": "Dewiswch genre isod, neu defnyddiwch y bar chwilio uchod.",
    "All genres": "Pob genre",
    "Select a genre to see every matching programme.": "Dewiswch genre i weld pob rhaglen sy'n cyfateb.",
    "BROWSE PROGRAMMES  →": "PORI RHAGLENNI  →",
    "Programmes": "Rhaglenni",
    "NEWS": "NEWYDDION",
    "TRAVEL": "TEITHIO",
    "COMEDY": "COMEDI",
    "TRUE CRIME": "TROSEDD WIR",
    "TECHNOLOGY": "TECHNOLEG",
    "SCIENCE": "GWYDDONIAETH",
    "BUSINESS": "BUSNES",
    "GAMING": "GEMAU",
    "ENTERTAINMENT": "ADLONIANT",
    "SPORT": "CHWARAEON",
    "HEALTH": "IECHYD",
    "News": "Newyddion",
    "Travel": "Teithio",
    "History": "Hanes",
    "Comedy": "Comedi",
    "True Crime": "Trosedd Wir",
    "Technology": "Technoleg",
    "Science": "Gwyddoniaeth",
    "Business": "Busnes",
    "Gaming": "Gemau",
    "Entertainment": "Adloniant",
    "Sport": "Chwaraeon",
    "Health": "Iechyd",
    "Headlines, investigations and current affairs": "Penawdau, ymchwiliadau a materion cyfoes",
    "Journeys, places and stories from around the world": "Teithiau, lleoedd a straeon o bob cwr o'r byd",
    "People and events that shaped our world": "Pobl a digwyddiadau a luniodd ein byd",
    "Stand-up, panel shows and funny conversations": "Comedi stand-yp, sioeau panel a sgyrsiau doniol",
    "Real cases, mysteries and investigations": "Achosion go iawn, dirgelion ac ymchwiliadau",
    "Digital culture, inventions and the future": "Diwylliant digidol, dyfeisiadau a'r dyfodol",
    "Discoveries, nature and how things work": "Darganfyddiadau, natur a sut mae pethau'n gweithio",
    "Money, markets, careers and entrepreneurship": "Arian, marchnadoedd, gyrfaoedd ac entrepreneuriaeth",
    "Games, creators and player culture": "Gemau, crewyr a diwylliant chwaraewyr",
    "Film, television, music and celebrity stories": "Ffilm, teledu, cerddoriaeth a straeon enwogion",
    "Matches, athletes and expert sporting analysis": "Gemau, athletwyr a dadansoddiad chwaraeon arbenigol",
    "Wellbeing, medicine and healthier living": "Llesiant, meddygaeth a byw'n iachach",

    "Picked for you": "Wedi'i ddewis i chi",
    "Recommendations use your selected genres and preferred episode length.": "Mae argymhellion yn defnyddio eich genres a'ch hyd penodau.",
    "Your listening profile is ready for a few details": "Mae eich proffil gwrando yn barod am ychydig o fanylion",
    "Choose your favourite genres and episode length to unlock tailored recommendations.": "Dewiswch eich hoff genres a hyd penodau i ddatgloi argymhellion personol.",
    "Set up your preferences  →": "Gosod eich dewisiadau  →",
    "Explore the catalogue while you decide": "Archwiliwch y catalog wrth benderfynu",
    "YOUR GENRES": "EICH GENRES",
    "EPISODE LENGTH": "HYD PENODAU",
    "Edit preferences": "Golygu dewisiadau",
    "Your favourites": "Eich ffefrynnau",
    "The programmes you have saved for later.": "Y rhaglenni rydych wedi'u cadw ar gyfer yn ddiweddarach.",
    "No favourites saved yet": "Dim ffefrynnau wedi'u cadw eto",
    "Open any programme and tap the heart to keep it here.": "Agorwch unrhyw raglen a thapiwch y galon i'w chadw yma.",
    "Your downloads": "Eich lawrlwythiadau",
    "Programmes saved to your simulated downloads.": "Rhaglenni wedi'u cadw i'ch lawrlwythiadau efelychiedig.",
    "No downloads yet": "Dim lawrlwythiadau eto",
    "Open any programme and click Download to keep it here.": "Agorwch unrhyw raglen a chliciwch Lawrlwytho i'w chadw yma.",
    "A record of what you have played in BBC Sounds.": "Cofnod o'r hyn rydych wedi'i chwarae yn BBC Sounds.",
    "Your history is empty": "Mae eich hanes yn wag",
    "Play a programme and it will appear here.": "Chwaraewch raglen a bydd yn ymddangos yma.",
    "Clear history": "Clirio hanes",
    "Podcasts you rated": "Podlediadau rydych chi wedi'u graddio",
    "Every programme you have scored is collected here.": "Mae pob rhaglen rydych chi wedi'i graddio wedi'i chasglu yma.",
    "No ratings yet": "Dim sgoriau eto",
    "Listen to a programme, then add a rating from its details page.": "Gwrandewch ar raglen, yna ychwanegwch sgôr o'i thudalen fanylion.",
    "ratings in your library": "o sgoriau yn eich llyfrgell",
    "Select a programme to update or remove its score.": "Dewiswch raglen i ddiweddaru neu dynnu ei sgôr.",
    "Your rating": "Eich sgôr",
    "YOUR RATING": "EICH SGÔR",
    "Not rated": "Heb ei graddio",
    "Change rating": "Newid sgôr",
    "Your listening report": "Eich adroddiad gwrando",
    "A snapshot of your recent listening activity.": "Cipolwg ar eich gweithgarwch gwrando diweddar.",
    "total plays": "cyfanswm gwrandawiadau",
    "programmes played": "rhaglenni a chwaraewyd",
    "average rating": "sgôr gyfartalog",
    "Your listening highlights": "Uchafbwyntiau eich gwrando",
    "MOST PLAYED": "A CHWARAEWYD FWYAF",
    "No listening data yet": "Dim data gwrando eto",
    "Play a programme to start your personal report.": "Chwaraewch raglen i ddechrau eich adroddiad personol.",
    "Your rated programmes": "Eich rhaglenni wedi'u graddio",

    "Profile & survey": "Proffil ac arolwg",
    "Update your preferences whenever your listening changes.": "Diweddarwch eich dewisiadau pryd bynnag mae eich gwrando'n newid.",
    "YOUR PROFILE": "EICH PROFFIL",
    "BBC Sounds listener": "Gwrandäwr BBC Sounds",
    "Choose your name...": "Dewiswch eich enw...",
    "Save name": "Cadw enw",
    "Name cleared.": "Enw wedi'i glirio.",
    "CHOOSE PROFILE PICTURE": "DEWISWCH LUN PROFFIL",
    "CHANGE PASSWORD": "NEWID CYFRINAIR",
    "Current password": "Cyfrinair cyfredol",
    "New password": "Cyfrinair newydd",
    "Confirm password": "Cadarnhau cyfrinair",
    "Update password": "Diweddaru cyfrinair",
    "Password updated.": "Cyfrinair wedi'i ddiweddaru.",
    "Listening preferences": "Dewisiadau gwrando",
    "Survey status: complete": "Statws yr arolwg: wedi'i gwblhau",
    "Survey status: not completed": "Statws yr arolwg: heb ei gwblhau",
    "FAVOURITE GENRES": "HOFF GENRES",
    "PREFERRED EPISODE LENGTH": "HYD PENODAU A DDEWISWYD",
    "None selected": "Dim wedi'i ddewis",
    "Not selected": "Heb ei ddewis",
    "Short": "Byr",
    "Medium": "Canolig",
    "Long": "Hir",
    "Edit survey answers": "Golygu atebion yr arolwg",
    "Reset survey": "Ailosod yr arolwg",
    "Build your listening profile": "Adeiladwch eich proffil gwrando",
    "Choose up to five genres and an episode length.": "Dewiswch hyd at bump o genres a hyd penodau.",
    "Episode length": "Hyd penodau",
    "Pick the average episode length you enjoy most.": "Dewiswch yr hyd penodau cyfartalog rydych yn ei fwynhau fwyaf.",
    "Save preferences": "Cadw dewisiadau",
    "Accessibility settings": "Gosodiadau hygyrchedd",
    "Adjust text size and switch between Dark, Light, and High contrast themes.": "Addaswch faint y testun, yr iaith, a newidiwch rhwng themâu Tywyll, Golau a Chyferbyniad Uchel.",
    "TEXT SIZE": "MAINT TESTUN",
    "APPEARANCE THEME": "THEMA YMDDANGOSIAD",
    "LANGUAGE": "IAITH",
    "SCREEN READER": "DARLLENYDD SGRIN",
    "Dark  ·  Default": "Tywyll  ·  Rhagosodedig",
    "Dark": "Tywyll",
    "Light": "Golau",
    "High contrast": "Cyferbyniad uchel",
    "English": "Saesneg (English)",
    "Cymraeg (Welsh)": "Cymraeg",
    "English  ·  Default": "Saesneg  ·  Rhagosodedig",
    "Cymraeg  ·  Welsh": "Cymraeg",
    "A−  Smaller": "A−  Llai",
    "A+  Larger": "A+  Mwy",
    "ANIMATIONS": "ANIMEIDDIADAU",
    "Smooth  ·  Default": "Llyfn  ·  Rhagosodedig",
    "Reduced motion  ·  Faster on older devices": "Llai o symudiad  ·  Cyflymach ar ddyfeisiau hŷn",
    "Smooth": "Llyfn",
    "Reduced motion": "Llai o symudiad",
    "Off  ·  Default": "I ffwrdd  ·  Rhagosodedig",
    "On  ·  Reads buttons, pages, and cards aloud": "Ymlaen  ·  Yn darllen botymau a chardiau yn uchel",
    "Off": "I ffwrdd",
    "On": "Ymlaen",
    "Reset accessibility settings": "Ailosod gosodiadau hygyrchedd",

    "Q&A": "C&A",
    "Select a question below to see how BBC Sounds features work.": "Dewiswch gwestiwn isod i weld sut mae nodweddion BBC Sounds yn gweithio.",
    "How are my recommendations chosen?": "Sut mae fy argymhellion yn cael eu dewis?",
    "Recommendations on the For you tab match your saved favourite genres and preferred episode length (Short, Medium, or Long), weighted toward higher-rated programmes.": "Mae argymhellion ar y tab I chi yn cyfateb i'ch hoff genres a'ch hyd penodau (Byr, Canolig, neu Hir), wedi'u pwysoli tuag at raglenni â sgôr uwch.",
    "How do I rate a programme?": "Sut ydw i'n graddio rhaglen?",
    "Open any podcast by clicking its picture or Details button, press Listen now at least once, and then click Rate this programme to choose a 1 to 5 star score.": "Agorwch unrhyw bodlediad drwy glicio ei lun neu'r botwm Manylion, pwyswch Gwrando nawr o leiaf unwaith, ac yna cliciwch Graddio'r rhaglen hon i ddewis sgôr rhwng 1 a 5 seren.",
    "Why does it say playback is simulated?": "Pam mae'n dweud bod y chwarae wedi'i efelychu?",
    "This prototype simulates audio playback so you can explore recommendations, track your listening history, and rate programmes without streaming live audio.": "Mae'r prototeip hwn yn efelychu chwarae sain fel y gallwch archwilio argymhellion, tracio eich hanes gwrando, a graddio rhaglenni heb ffrydio sain fyw.",
    "How do I save or remove favourites?": "Sut ydw i'n cadw neu dynnu ffefrynnau?",
    "Click any podcast picture to open its details page, then click Save to favourites. Saved shows appear in the Favourites tab and can be removed at any time.": "Cliciwch unrhyw lun podlediad i agor ei dudalen fanylion, yna cliciwch Cadw i ffefrynnau. Mae sioeau wedi'u cadw yn ymddangos yn y tab Ffefrynnau a gellir eu tynnu ar unrhyw adeg.",
    "How do I change text size or switch themes?": "Sut ydw i'n newid maint y testun neu'r thema?",
    "Use the Accessibility settings above to adjust text size (80%–140%) or switch between Dark, Light, and High contrast themes. Your choices are saved automatically to your Listener ID.": "Defnyddiwch y gosodiadau hygyrchedd uchod i addasu maint y testun (80%–140%), yr iaith, neu newid rhwng themâu Tywyll, Golau a Chyferbyniad Uchel. Mae eich dewisiadau'n cael eu cadw'n awtomatig.",
    "Can I update or reset my listening survey?": "A allaf ddiweddaru neu ailosod fy arolwg gwrando?",
    "Yes — click Edit survey answers above to update your favourite genres (up to five) or preferred episode length, or click Reset survey to clear your saved preferences.": "Gallwch — cliciwch Golygu atebion yr arolwg uchod i ddiweddaru eich hoff genres (hyd at bump) neu hyd penodau, neu cliciwch Ailosod yr arolwg i glirio eich dewisiadau.",

    "NOW PLAYING": "YN CHWARAE NAWR",
    "♥  Save to favourites": "♥  Cadw i ffefrynnau",
    "♥  Remove from favourites": "♥  Tynnu o ffefrynnau",
    "★  Rate this programme": "★  Graddio'r rhaglen hon",
    "Rate this programme": "Graddio'r rhaglen hon",
    "Update your rating": "Diweddaru eich sgôr",
    "Select a star rating from 1 to 5.": "Dewiswch sgôr seren rhwng 1 a 5.",
    "Save rating": "Cadw sgôr",
    "YOUR LISTENING": "EICH GWRANDO",
    "LISTENER RATINGS": "SGORIAU GWRANDAWYR",
    "No listener ratings yet.": "Dim sgoriau gwrandawyr eto.",
    "PROGRAMME DETAILS": "MANYLION Y RHAGLEN",
    "NEW EPISODES": "PENODAU NEWYDD",
    "BBC REGION": "RHANBARTH BBC",
    "DOWNLOADS_CAP": "LAWRLWYTHIADAU",
    "AWARD WINNER": "ENILLYDD GWOBR",
    "★  Award Winner": "★  Enillydd Gwobr",
    "No": "Na",
    "Download": "Lawrlwytho",
    "×  Remove download": "×  Tynnu lawrlwythiad",
    "Download is simulated": "Mae'r lawrlwytho wedi'i efelychu",
    "You haven't listened to this podcast yet.": "Nid ydych chi wedi gwrando ar y podlediad hwn eto.",
    "Not yet rated": "Heb ei graddio eto",
    "Playback is simulated": "Mae'r chwarae wedi'i efelychu",
    "You can't rate this programme until you've listened to it.": "Ni allwch raddio'r rhaglen hon nes i chi wrando arni.",
    "SECRET EASTER EGG": "WY PASG CYFRINACHOL",
    "BBC Sounds Snake": "Neidr BBC Sounds",
    "BBC Sounds Card Match": "Cyfateb Cardiau BBC Sounds",
    "BBC Sounds Flappy Bird": "Flappy Bird BBC Sounds",
    "Activate easter egg": "Gweithredu wy pasg",
    "Easter egg activated ✓": "Wy pasg wedi'i weithredu ✓",
  };

  function setLanguage(langCode) {
    currentLanguage = String(langCode || "").toLowerCase() === "cy" ? "cy" : "en";
    document.documentElement.lang = currentLanguage;
    return currentLanguage;
  }

  function getLanguage() {
    return currentLanguage;
  }

  function t(text) {
    if (currentLanguage !== "cy" || typeof text !== "string" || !text) {
      return text;
    }
    if (Object.prototype.hasOwnProperty.call(TRANSLATIONS_CY, text)) {
      return TRANSLATIONS_CY[text];
    }
    let m = text.match(/^Good to have you back, (.+)!$/);
    if (m) return `Braf eich cael yn ôl, ${m[1]}!`;

    m = text.match(/^Listener ID  ·  (.+)$/);
    if (m) return `ID Gwrandäwr  ·  ${m[1]}`;

    m = text.match(/^★ ([0-9.]+) \/ 5 average$/);
    if (m) return `★ ${m[1]} / 5 cyfartaledd`;

    m = text.match(/^(\d+) programmes$/);
    if (m) return `${m[1]} o raglenni`;

    m = text.match(/^Page (\d+) of (\d+)$/);
    if (m) return `Tudalen ${m[1]} o ${m[2]}`;

    m = text.match(/^(\d+) plays?$/);
    if (m) {
      const n = parseInt(m[1], 10);
      return n === 1 ? "1 gwrandawiad" : `${n} o wrandawiadau`;
    }

    m = text.match(/^(\d+)%  ·  (Default|Larger|Smaller)$/);
    if (m) {
      const kind = { Default: "Rhagosodedig", Larger: "Mwy", Smaller: "Llai" }[m[2]];
      return `${m[1]}%  ·  ${kind}`;
    }

    m = text.match(/^←  Back to (.+)$/);
    if (m) return `←  Yn ôl i ${t(m[1])}`;

    if (text.startsWith("Last played")) {
      return text
        .replace("Last played", "Chwaraewyd ddiwethaf")
        .replace("average", "cyfartaledd")
        .replace("Not yet rated", "Heb ei graddio eto");
    }
    return text;
  }

  window.BBCI18n = { t, setLanguage, getLanguage };
})();
