"""Every sentence SunoDekho speaks, in the four languages the prototype ships with.

Hindi, Kannada and Tamil are written in their own scripts so text-to-speech pronounces them
properly and captions show the rider's script. Other Sarvam Bulbul languages (Bengali, Gujarati,
Malayalam, Marathi, Odia, Punjabi, Telugu) fall back to English text, which is translated by
Sarvam when a key is set.
"""

LANGS = ["hi", "en", "kn", "ta"]
BCP47 = {
    "hi": "hi-IN", "en": "en-IN", "kn": "kn-IN", "ta": "ta-IN", "te": "te-IN", "ml": "ml-IN",
    "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "od": "od-IN", "pa": "pa-IN",
}
LANG_NAMES = {"hi": "हिंदी", "en": "English", "kn": "ಕನ್ನಡ", "ta": "தமிழ்"}

M = {
    "greet": {
        "en": "Namaste! I'm SunoDekho, I'll help you catch your bus. Where are you headed today?",
        "hi": "नमस्ते! मैं सुनो देखो हूँ, बस पकड़ने में आपकी मदद करूँगा। आज कहाँ चलना है?",
        "kn": "ನಮಸ್ಕಾರ! ನಾನು ಸುನೋ ದೇಖೋ, ಬಸ್ ಹಿಡಿಯಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಇವತ್ತು ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?",
        "ta": "வணக்கம்! நான் சுனோ தேகோ, பஸ் பிடிக்க உதவுகிறேன். இன்று எங்கே போக வேண்டும்?",
    },
    "confirm_suggest": {
        "en": "Take {route} from {origin} to {dest}. Shall I wait for it?",
        "hi": "{origin} से {dest} के लिए {route} लीजिए। इसका इंतज़ार करूँ?",
        "kn": "{origin}ಇಂದ {dest}ಗೆ {route} ಬಸ್. ಅದಕ್ಕಾಗಿ ಕಾಯಲೇ?",
        "ta": "{origin} இருந்து {dest}க்கு {route} பஸ். அதற்காகக் காத்திருக்கலாமா?",
    },
    "already_here": {
        "en": "You're at {origin} right now. Where do you want to go from here?",
        "hi": "आप अभी {origin} पर ही हैं। यहाँ से कहाँ जाना है?",
        "kn": "ನೀವು ಈಗ {origin}ನಲ್ಲೇ ಇದ್ದೀರಿ. ಇಲ್ಲಿಂದ ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?",
        "ta": "நீங்கள் இப்போது {origin}ல் தான் இருக்கிறீர்கள். இங்கிருந்து எங்கே போக வேண்டும்?",
    },
    "unknown_place": {
        "en": "I can't find that place on my routes yet. Try Silk Board, KR Puram or Hebbal.",
        "hi": "यह जगह अभी मेरे रूट पर नहीं मिली। सिल्क बोर्ड, केआर पुरम या हेब्बाल बोलकर देखिए।",
        "kn": "ಆ ಜಾಗ ಇನ್ನೂ ನನ್ನ ರೂಟ್‌ನಲ್ಲಿ ಸಿಗಲಿಲ್ಲ. ಸಿಲ್ಕ್ ಬೋರ್ಡ್, ಕೆಆರ್ ಪುರ ಅಥವಾ ಹೆಬ್ಬಾಳ ಎಂದು ಹೇಳಿ ನೋಡಿ.",
        "ta": "அந்த இடம் இன்னும் என் ரூட்டில் இல்லை. சில்க் போர்டு, கே ஆர் புரம் அல்லது ஹெப்பாள் சொல்லிப் பாருங்கள்.",
    },
    "ask_route": {
        "en": "Which bus number?",
        "hi": "कौन सी बस? नंबर बताइए।",
        "kn": "ಯಾವ ಬಸ್? ನಂಬರ್ ಹೇಳಿ.",
        "ta": "எந்த பஸ்? நம்பர் சொல்லுங்கள்.",
    },
    "ask_dest": {
        "en": "Where are you headed? For example Silk Board, Marathahalli or Hebbal.",
        "hi": "कहाँ चलना है? जैसे सिल्क बोर्ड, मराठाहल्ली या हेब्बाल।",
        "kn": "ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು? ಉದಾಹರಣೆಗೆ ಸಿಲ್ಕ್ ಬೋರ್ಡ್, ಮಾರತಹಳ್ಳಿ ಅಥವಾ ಹೆಬ್ಬಾಳ.",
        "ta": "எங்கே போக வேண்டும்? உதாரணமாக சில்க் போர்டு, மாரத்தஹள்ளி அல்லது ஹெப்பாள்.",
    },
    "confirm": {
        "en": "{route} to {dest}, correct?",
        "hi": "{route}, {dest} तक। सही है?",
        "kn": "{route}, {dest}ಗೆ. ಸರಿನಾ?",
        "ta": "{route}, {dest} வரை. சரியா?",
    },
    "confirmed": {
        "en": "Okay. {route} in about {eta} minutes. I'm listening and watching for it.",
        "hi": "ठीक है। {route} लगभग {eta} मिनट में। सुनो देखो सुन भी रहा है, देख भी रहा है।",
        "kn": "ಸರಿ. {route} ಸುಮಾರು {eta} ನಿಮಿಷದಲ್ಲಿ. ಸುನೋ ದೇಖೋ ಕೇಳುತ್ತಿದೆ, ನೋಡುತ್ತಿದೆ.",
        "ta": "சரி. {route} சுமார் {eta} நிமிடத்தில். சுனோ தேகோ கேட்கிறது, பார்க்கிறது.",
    },
    "not_served": {
        "en": "{route} doesn't go to {dest}.",
        "hi": "{route} {dest} नहीं जाती।",
        "kn": "{route} {dest}ಗೆ ಹೋಗುವುದಿಲ್ಲ.",
        "ta": "{route} {dest} போகாது.",
    },
    "unknown_route": {
        "en": "I don't have route {route} yet. This prototype knows route 500-D.",
        "hi": "रूट {route} अभी मेरे पास नहीं है। अभी मैं 500-D जानता हूँ।",
        "kn": "ರೂಟ್ {route} ಇನ್ನೂ ನನ್ನ ಬಳಿ ಇಲ್ಲ. ಈಗ 500-D ಮಾತ್ರ ಗೊತ್ತು.",
        "ta": "ரூட் {route} இன்னும் என்னிடம் இல்லை. இப்போது 500-D மட்டும் தெரியும்.",
    },
    "announced": {
        "en": "SunoDekho! Your {route} was announced. About {eta} minutes.",
        "hi": "सुनो देखो! आपकी {route} आ रही है, लगभग {eta} मिनट में।",
        "kn": "ಸುನೋ ದೇಖೋ! ನಿಮ್ಮ {route} ಬರುತ್ತಿದೆ, ಸುಮಾರು {eta} ನಿಮಿಷ.",
        "ta": "சுனோ தேகோ! உங்கள் {route} வருகிறது, சுமார் {eta} நிமிடம்.",
    },
    "bus_here": {
        "en": "SunoDekho! Your bus is here. {route}, at {clock} o'clock, {steps} steps away. Front door.",
        "hi": "सुनो देखो! आपकी बस आ गई है। {route}, {clock} बजे की तरफ़, {steps} कदम। आगे का दरवाज़ा।",
        "kn": "ಸುನೋ ದೇಖೋ! ನಿಮ್ಮ ಬಸ್ ಬಂತು. {route}, {clock} ಗಂಟೆ ದಿಕ್ಕು, {steps} ಹೆಜ್ಜೆ. ಮುಂದಿನ ಬಾಗಿಲು.",
        "ta": "சுனோ தேகோ! உங்கள் பஸ் வந்துவிட்டது. {route}, {clock} மணி திசை, {steps} அடி. முன் கதவு.",
    },
    "other_bus": {"en": "{seen}.", "hi": "{seen}।", "kn": "{seen}.", "ta": "{seen}."},
    "similar": {
        "en": "This is {seen}, not yours.",
        "hi": "यह {seen} है, आपकी नहीं।",
        "kn": "ಇದು {seen}, ನಿಮ್ಮದಲ್ಲ.",
        "ta": "இது {seen}, உங்களுடையது இல்லை.",
    },
    "wrong_dir": {
        "en": "{route}, but going to {headsign}. Not yours.",
        "hi": "{route}, पर {headsign} की तरफ़ जा रही है। आपकी नहीं।",
        "kn": "{route}, ಆದರೆ {headsign} ಕಡೆ ಹೋಗುತ್ತಿದೆ. ನಿಮ್ಮದಲ್ಲ.",
        "ta": "{route}, ஆனால் {headsign} பக்கம் போகிறது. உங்களுடையது இல்லை.",
    },
    "cant_read": {
        "en": "A bus is coming, I can't read it yet. Wait.",
        "hi": "एक बस आ रही है, नंबर अभी पढ़ नहीं पा रहा। रुकिए।",
        "kn": "ಒಂದು ಬಸ್ ಬರುತ್ತಿದೆ, ನಂಬರ್ ಇನ್ನೂ ಓದಲು ಆಗುತ್ತಿಲ್ಲ. ಕಾಯಿರಿ.",
        "ta": "ஒரு பஸ் வருகிறது, நம்பர் இன்னும் படிக்க முடியவில்லை. காத்திருங்கள்.",
    },
    "eye_only": {
        "en": "Looks like {route}. Checking, wait.",
        "hi": "{route} जैसी लग रही है। जाँच रहा हूँ, रुकिए।",
        "kn": "{route} ತರಹ ಕಾಣುತ್ತಿದೆ. ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇನೆ, ಕಾಯಿರಿ.",
        "ta": "{route} மாதிரி தெரிகிறது. சரிபார்க்கிறேன், காத்திருங்கள்.",
    },
    "disagree": {
        "en": "This is {seen}. {route} isn't here yet.",
        "hi": "यह {seen} है। {route} अभी नहीं आई।",
        "kn": "ಇದು {seen}. {route} ಇನ್ನೂ ಬಂದಿಲ್ಲ.",
        "ta": "இது {seen}. {route} இன்னும் வரவில்லை.",
    },
    "onboard_ack": {
        "en": "Got it. I'll tell you before {dest}.",
        "hi": "ठीक है। {dest} से पहले बता दूँगा।",
        "kn": "ಸರಿ. {dest} ಬರುವ ಮುಂಚೆ ಹೇಳುತ್ತೇನೆ.",
        "ta": "சரி. {dest} வருவதற்கு முன் சொல்கிறேன்.",
    },
    "next_stop": {
        "en": "{dest} is next. Get ready.",
        "hi": "अगला स्टॉप {dest}। तैयार हो जाइए।",
        "kn": "ಮುಂದಿನ ಸ್ಟಾಪ್ {dest}. ಸಿದ್ಧರಾಗಿ.",
        "ta": "அடுத்த ஸ்டாப் {dest}. தயாராகுங்கள்.",
    },
    "arrived": {
        "en": "This is {dest}.",
        "hi": "यह {dest} है।",
        "kn": "ಇದು {dest}.",
        "ta": "இது {dest}.",
    },
    "noise": {
        "en": "Too much noise, please say it again.",
        "hi": "बहुत शोर है, फिर से बोलिए।",
        "kn": "ತುಂಬಾ ಶಬ್ದ ಇದೆ, ಮತ್ತೆ ಹೇಳಿ.",
        "ta": "ரொம்ப சத்தம், மீண்டும் சொல்லுங்கள்.",
    },
    "spell": {
        "en": "Say the bus number one character at a time.",
        "hi": "बस नंबर एक-एक अक्षर करके बोलिए।",
        "kn": "ಬಸ್ ನಂಬರ್ ಒಂದೊಂದೇ ಅಕ್ಷರ ಹೇಳಿ.",
        "ta": "பஸ் நம்பரை ஒவ்வொரு எழுத்தாகச் சொல்லுங்கள்.",
    },
    "silence": {
        "en": "I didn't hear anything. Please speak again.",
        "hi": "कुछ सुनाई नहीं दिया। फिर से बोलिए।",
        "kn": "ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.",
        "ta": "எதுவும் கேட்கவில்லை. மீண்டும் சொல்லுங்கள்.",
    },
    "no_network": {
        "en": "No network. Please ask someone nearby.",
        "hi": "नेटवर्क नहीं है। पास में किसी से पूछिए।",
        "kn": "ನೆಟ್‌ವರ್ಕ್ ಇಲ್ಲ. ಹತ್ತಿರ ಯಾರನ್ನಾದರೂ ಕೇಳಿ.",
        "ta": "நெட்வொர்க் இல்லை. அருகில் யாரிடமாவது கேளுங்கள்.",
    },
    "paused": {
        "en": "Alerts paused. Tap to talk when you need me.",
        "hi": "अलर्ट रोक दिए। ज़रूरत हो तो टैप करके बोलिए।",
        "kn": "ಎಚ್ಚರಿಕೆಗಳನ್ನು ನಿಲ್ಲಿಸಿದೆ. ಬೇಕಾದಾಗ ಟ್ಯಾಪ್ ಮಾಡಿ ಮಾತನಾಡಿ.",
        "ta": "அறிவிப்புகள் நிறுத்தப்பட்டன. தேவைப்பட்டால் தட்டிப் பேசுங்கள்.",
    },
    "no_announcement": {
        "en": "No announcement yet.",
        "hi": "अभी कोई घोषणा नहीं हुई।",
        "kn": "ಇನ್ನೂ ಯಾವುದೇ ಘೋಷಣೆ ಇಲ್ಲ.",
        "ta": "இன்னும் அறிவிப்பு இல்லை.",
    },
    "eta": {
        "en": "{route} in about {eta} minutes.",
        "hi": "{route} लगभग {eta} मिनट में।",
        "kn": "{route} ಸುಮಾರು {eta} ನಿಮಿಷದಲ್ಲಿ.",
        "ta": "{route} சுமார் {eta} நிமிடத்தில்.",
    },
    "no_trip": {
        "en": "No trip set yet. Tell me your bus and where you're going.",
        "hi": "अभी कोई यात्रा सेट नहीं है। बस और जगह बताइए।",
        "kn": "ಇನ್ನೂ ಪ್ರಯಾಣ ಸೆಟ್ ಆಗಿಲ್ಲ. ಬಸ್ ಮತ್ತು ಜಾಗ ಹೇಳಿ.",
        "ta": "இன்னும் பயணம் அமைக்கப்படவில்லை. பஸ் மற்றும் இடத்தைச் சொல்லுங்கள்.",
    },
    "lang_switched": {
        "en": "Okay, I'll speak English.",
        "hi": "ठीक है, अब हिंदी में बोलूँगा।",
        "kn": "ಸರಿ, ಇನ್ನು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ.",
        "ta": "சரி, இனி தமிழில் பேசுகிறேன்.",
    },
    "didnt_understand": {
        "en": "Sorry, I didn't get that. Say your bus and where you're going.",
        "hi": "माफ़ कीजिए, समझ नहीं आया। बस और जगह फिर से बोलिए।",
        "kn": "ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಬಸ್ ಮತ್ತು ಜಾಗ ಮತ್ತೆ ಹೇಳಿ.",
        "ta": "மன்னிக்கவும், புரியவில்லை. பஸ் மற்றும் இடத்தை மீண்டும் சொல்லுங்கள்.",
    },
    "greet_at": {
        "en": "Namaste! I'm SunoDekho. You're at {origin}. Where are you headed?",
        "hi": "नमस्ते! मैं सुनो देखो हूँ। आप {origin} स्टॉप पर हैं। कहाँ जाना है?",
        "kn": "ನಮಸ್ಕಾರ! ನಾನು ಸುನೋ ದೇಖೋ. ನೀವು {origin} ನಿಲ್ದಾಣದಲ್ಲಿದ್ದೀರಿ. ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?",
        "ta": "வணக்கம்! நான் சுனோ தேகோ. நீங்கள் {origin} நிறுத்தத்தில் இருக்கிறீர்கள். எங்கே போக வேண்டும்?",
    },
    "greet_where": {
        "en": "Namaste! I'm SunoDekho. Which bus stop are you at?",
        "hi": "नमस्ते! मैं सुनो देखो हूँ। आप किस बस स्टॉप पर हैं?",
        "kn": "ನಮಸ್ಕಾರ! ನಾನು ಸುನೋ ದೇಖೋ. ನೀವು ಯಾವ ಬಸ್ ನಿಲ್ದಾಣದಲ್ಲಿದ್ದೀರಿ?",
        "ta": "வணக்கம்! நான் சுனோ தேகோ. நீங்கள் எந்த பஸ் நிறுத்தத்தில் இருக்கிறீர்கள்?",
    },
    "ask_origin": {
        "en": "Which bus stop are you at right now?",
        "hi": "आप अभी किस बस स्टॉप पर हैं?",
        "kn": "ನೀವು ಈಗ ಯಾವ ಬಸ್ ನಿಲ್ದಾಣದಲ್ಲಿದ್ದೀರಿ?",
        "ta": "நீங்கள் இப்போது எந்த பஸ் நிறுத்தத்தில் இருக்கிறீர்கள்?",
    },
    "origin_set": {
        "en": "Got it, you're at {origin}. Where are you headed?",
        "hi": "ठीक है, आप {origin} पर हैं। कहाँ जाना है?",
        "kn": "ಸರಿ, ನೀವು {origin}ನಲ್ಲಿದ್ದೀರಿ. ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?",
        "ta": "சரி, நீங்கள் {origin}இல் இருக்கிறீர்கள். எங்கே போக வேண்டும்?",
    },
    "near_stop": {
        "en": "You're at {origin}.",
        "hi": "आप {origin} पर हैं।",
        "kn": "ನೀವು {origin}ನಲ್ಲಿದ್ದೀರಿ.",
        "ta": "நீங்கள் {origin}இல் இருக்கிறீர்கள்.",
    },
    "no_eye": {
        "en": "Camera reading is off, so I can't read the bus board. I'll tell you when {route} is announced, but please ask someone to confirm the board.",
        "hi": "कैमरा से बोर्ड पढ़ना बंद है। {route} की घोषणा होते ही बताऊँगा, पर बोर्ड किसी से पक्का कर लीजिए।",
        "kn": "ಕ್ಯಾಮೆರಾ ಓದುವಿಕೆ ಆಫ್ ಆಗಿದೆ. {route} ಘೋಷಣೆಯಾದಾಗ ಹೇಳುತ್ತೇನೆ, ಆದರೆ ಬೋರ್ಡ್ ಯಾರಾದರೂ ಖಚಿತಪಡಿಸಲಿ.",
        "ta": "கேமரா வாசிப்பு அணைக்கப்பட்டுள்ளது. {route} அறிவிக்கப்பட்டதும் சொல்கிறேன், ஆனால் பலகையை யாரிடமாவது உறுதிப்படுத்துங்கள்.",
    },
    "location_shared": {
        "en": "Sending your location to {name}.",
        "hi": "{name} को आपकी लोकेशन भेज रहा हूँ।",
        "kn": "{name} ಅವರಿಗೆ ನಿಮ್ಮ ಸ್ಥಳ ಕಳುಹಿಸುತ್ತಿದ್ದೇನೆ.",
        "ta": "{name}க்கு உங்கள் இருப்பிடத்தை அனுப்புகிறேன்.",
    },
    "no_caregiver": {
        "en": "No caregiver is saved yet. Add one in Settings.",
        "hi": "अभी कोई साथी सेव नहीं है। सेटिंग्स में जोड़िए।",
        "kn": "ಇನ್ನೂ ಯಾರೂ ಸೇವ್ ಆಗಿಲ್ಲ. ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಸೇರಿಸಿ.",
        "ta": "இன்னும் யாரும் சேமிக்கப்படவில்லை. அமைப்புகளில் சேர்க்கவும்.",
    },
}


def say(key: str, lang: str, **params) -> str:
    table = M[key]
    template = table.get(lang) or table["en"]
    return template.format(**params)
