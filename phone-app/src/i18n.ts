export type Lang = 'ur' | 'roman' | 'en'
type Row = [en: string, roman: string, ur: string]

// Every word in the app is on this page. {x} is filled in by the screen.
const S = {
  // start
  app: ['Poori Dihari', 'Poori Dihari', 'پوری دیہاڑی'],
  who_are_you: ['Who are you?', 'Aap kaun hain?', 'آپ کون ہیں؟'],
  i_need_work: ['I want work', 'Mujhe kaam chahiye', 'مجھے کام چاہیے'],
  i_need_worker: ['I need a worker', 'Mujhe karigar chahiye', 'مجھے کاریگر چاہیے'],
  see_both: ['See both phones', 'Dono phone dekhein', 'دونوں فون دیکھیں'],
  your_number: ['Your mobile number', 'Aap ka mobile number', 'آپ کا موبائل نمبر'],
  send_code: ['Send code', 'Code bhejein', 'کوڈ بھیجیں'],
  enter_code: ['Enter the code', 'Code likhein', 'کوڈ لکھیں'],
  code_sent: ['We sent 4 numbers to {n}', '{n} par 4 number bheje hain', '{n} پر 4 نمبر بھیجے ہیں'],
  code_demo: ['Test code: 1234', 'Test code: 1234', 'ٹیسٹ کوڈ: 1234'],
  code_wrong: ['Wrong code. Try again.', 'Code ghalat hai. Dobara likhein.', 'کوڈ غلط ہے۔ دوبارہ لکھیں۔'],
  code_again: ['Send again', 'Dobara bhejein', 'دوبارہ بھیجیں'],
  number_wrong: ['Write 11 numbers, like 0300 1234567', '11 number likhein, jaise 0300 1234567', '11 نمبر لکھیں، جیسے 0300 1234567'],
  delete_digit: ['Delete', 'Mitayein', 'مٹائیں'],
  what_work: ['What work do you do?', 'Aap kya kaam karte hain?', 'آپ کیا کام کرتے ہیں؟'],
  day_wage: ['How much is a full day?', 'Poori dihari kitni?', 'پوری دیہاڑی کتنی؟'],
  day_wage_help: ['Your agent will try to reach this every day.', 'Aap ka agent roz itna poora karne ki koshish karega.', 'آپ کا ایجنٹ روز اتنا پورا کرنے کی کوشش کرے گا۔'],
  start: ['Start', 'Shuru karein', 'شروع کریں'],
  next: ['Next', 'Aage', 'آگے'],
  back: ['Back', 'Wapas', 'واپس'],
  listen: ['Listen', 'Sunein', 'سنیں'],
  chosen: ['chosen', 'chuna hua', 'چنا ہوا'],
  stop: ['Stop', 'Rokein', 'روکیں'],
  no_voice: ['This browser cannot read aloud.', 'Yeh browser parh kar nahi suna sakta.', 'یہ براؤزر پڑھ کر نہیں سنا سکتا۔'],
  close: ['Close', 'Band karein', 'بند کریں'],

  // trades
  t_paint: ['Paint', 'Rang', 'رنگ'],
  t_tap: ['Tap, pipe', 'Nal, pipe', 'نل، پائپ'],
  t_electric: ['Electric', 'Bijli', 'بجلی'],
  t_labour: ['Loading', 'Mazdoori', 'مزدوری'],
  t_brick: ['Bricks', 'Mistri', 'مستری'],
  t_wood: ['Wood', 'Lakri', 'لکڑی'],
  w_paint: ['Painter', 'Rang wala', 'رنگ والا'],
  w_tap: ['Plumber', 'Plumber', 'پلمبر'],
  w_electric: ['Electrician', 'Bijli wala', 'بجلی والا'],
  w_labour: ['Labourer', 'Mazdoor', 'مزدور'],
  w_brick: ['Mason', 'Raj mistri', 'راج مستری'],
  w_wood: ['Carpenter', 'Barhai', 'بڑھئی'],

  // extras and safety
  a_ladder: ['High place', 'Oonchi jagah', 'اونچی جگہ'],
  a_tools: ['Bring tools', 'Auzaar laye', 'اوزار لائے'],
  a_heavy: ['Heavy weight', 'Bhaari wazan', 'بھاری وزن'],
  a_rubbish: ['Take rubbish', 'Malba uthaye', 'ملبہ اٹھائے'],
  s_ladder: ['High place. Hold the ladder.', 'Oonchi jagah. Seerhi pakrein.', 'اونچی جگہ۔ سیڑھی پکڑیں۔'],
  s_power: ['Turn off the main switch.', 'Main switch band karein.', 'مین سوئچ بند کریں۔'],
  s_water: ['Turn off the water.', 'Paani band karein.', 'پانی بند کریں۔'],
  s_dust: ['Dust. Cover the mouth.', 'Dhool. Munh dhaanpein.', 'دھول۔ منہ ڈھانپیں۔'],
  s_heavy: ['Heavy. Two people lift.', 'Bhaari. Do log uthayein.', 'بھاری۔ دو لوگ اٹھائیں۔'],

  // time
  tomorrow: ['Tomorrow', 'Kal', 'کل'],
  morning: ['Morning', 'Subah', 'صبح'],
  noon: ['Afternoon', 'Dopahar', 'دوپہر'],
  evening: ['Evening', 'Shaam', 'شام'],
  night: ['Night', 'Raat', 'رات'],
  what_time: ['What time?', 'Kitne bajay?', 'کتنے بجے؟'],
  hour: ['Hour', 'Ghanta', 'گھنٹہ'],
  minute: ['Minute', 'Minute', 'منٹ'],
  calendar: ['My calendar', 'Mera calendar', 'میرا کیلنڈر'],
  job_1: ['1 job', '1 kaam', '1 کام'],
  jobs_n: ['{n} jobs', '{n} kaam', '{n} کام'],
  until: ['to {b}', '{b} tak', '{b} تک'],
  from_to: ['{a} to {b}', '{a} se {b} tak', '{a} سے {b} تک'],
  day_free: ['No work on this day', 'Is din koi kaam nahi', 'اس دن کوئی کام نہیں'],
  day_off: ['Day off', 'Chhutti', 'چھٹی'],
  month_before: ['Month before', 'Pichla mahina', 'پچھلا مہینہ'],
  month_after: ['Next month', 'Agla mahina', 'اگلا مہینہ'],
  time_gone: ['This time has passed. Choose a later one.', 'Yeh waqt guzar gaya. Aage ka waqt chunein.', 'یہ وقت گزر گیا۔ آگے کا وقت چنیں۔'],
  hours_n: ['{n} hours', '{n} ghantay', '{n} گھنٹے'],
  hours_1: ['1 hour', '1 ghanta', '1 گھنٹہ'],
  km: ['{n} km', '{n} km', '{n} کلومیٹر'],
  km_away: ['{n} km away', '{n} km door', '{n} کلومیٹر دور'],
  rs: ['Rs {n}', 'Rs {n}', '{n} روپے'],
  rate: ['{rs} an hour', '{rs} fi ghanta', '{rs} فی گھنٹہ'],

  // tabs
  home: ['Home', 'Ghar', 'گھر'],
  work: ['Work', 'Kaam', 'کام'],
  my_card: ['My card', 'Mera card', 'میرا کارڈ'],
  me: ['Me', 'Main', 'میں'],

  // worker home
  salam: ['Salam, {name}', 'Salam, {name}', 'سلام، {name}'],
  kal_ka_din: ['Your tomorrow', 'Kal ka din', 'کل کا دن'],
  aaj_ka_din: ['Your today', 'Aaj ka din', 'آج کا دن'],
  of_rs: ['of {rs}', '{rs} mein se', '{rs} میں سے'],
  more_needed: ['{rs} left', '{rs} baqi', '{rs} باقی'],
  ring_kal: ['You have {rs} for tomorrow. {left} left.', 'Kal ke {rs} ho gaye. {left} baqi hain.', 'کل کے {rs} ہو گئے۔ {left} باقی ہیں۔'],
  ring_aaj: ['You have {rs} for today. {left} left.', 'Aaj ke {rs} ho gaye. {left} baqi hain.', 'آج کے {rs} ہو گئے۔ {left} باقی ہیں۔'],
  ring_full: ['You have {rs}. Your day is full!', '{rs} ho gaye. Dihari poori!', '{rs} ہو گئے۔ دیہاڑی پوری!'],
  day_full: ['Day is full!', 'Dihari poori!', 'دیہاڑی پوری!'],
  my_agent: ['My agent', 'Mera agent', 'میرا ایجنٹ'],
  talk_agent: ['Talk to my agent', 'Agent se baat karein', 'ایجنٹ سے بات کریں'],
  tk_free: ['Yes, free then', 'Haan, us waqt free', 'ہاں، اس وقت فارغ'],
  tk_busy: ['No, already has work', 'Nahi, us waqt kaam hai', 'نہیں، اس وقت کام ہے'],
  tk_where: ['Where is the work?', 'Kaam kahan hai?', 'کام کہاں ہے؟'],
  tk_done: ['Yes, {n} jobs done', 'Haan, {n} kaam kiye', 'ہاں، {n} کام کیے'],
  tk_pays: ['Pays on time?', 'Paise waqt par?', 'پیسے وقت پر؟'],
  tk_trust: ['Yes. {n} jobs, {r} stars', 'Haan. {n} kaam, {r} sitaray', 'ہاں۔ {n} کام، {r} ستارے'],
  tp_time: ['Time', 'Waqt', 'وقت'],
  tp_place: ['Place', 'Jagah', 'جگہ'],
  tp_work: ['Work', 'Kaam', 'کام'],
  tp_terms: ['Terms', 'Shartein', 'شرطیں'],
  tk_terms: ['Yes, all fine', 'Haan, sab manzoor', 'ہاں، سب منظور'],
  my_terms: ['My terms', 'Meri shartein', 'میری شرطیں'],
  tell_terms: ['Tell your terms', 'Apni shartein batayein', 'اپنی شرطیں بتائیں'],
  terms_ask: ['Tell me your terms. What kind of work do you want?', 'Apni shartein batayein. Kaisa kaam chahiye?', 'اپنی شرطیں بتائیں۔ کیسا کام چاہیے؟'],
  terms_now: ['OK. From now on I will look for:', 'Theek hai. Ab main aisa kaam dhoondunga:', 'ٹھیک ہے۔ اب میں ایسا کام ڈھونڈوں گا:'],
  terms_none: ['OK. No terms now.', 'Theek hai. Ab koi shart nahi.', 'ٹھیک ہے۔ اب کوئی شرط نہیں۔'],
  terms_unclear: ['I did not understand. Say "light work" or "close to home".', 'Samajh nahi aaya. Kahein: halka kaam, ya qareeb ka kaam.', 'سمجھ نہیں آیا۔ کہیں: ہلکا کام، یا قریب کا کام۔'],
  terms_ok: ['All your terms are met', 'Aap ki sab shartein poori', 'آپ کی سب شرطیں پوری'],
  remove: ['Remove', 'Hatayein', 'ہٹائیں'],
  say_terms: ['Say it', 'Bol kar batayein', 'بول کر بتائیں'],
  tm_light: ['Light work', 'Halka kaam', 'ہلکا کام'],
  tm_pay: ['Higher pay', 'Zyada dihari', 'زیادہ دیہاڑی'],
  tm_near: ['Close to home', 'Qareeb ka kaam', 'قریب کا کام'],
  tm_short: ['Short hours', 'Kam ghantay', 'کم گھنٹے'],
  tm_day: ['Home by evening', 'Shaam tak ghar', 'شام تک گھر'],
  tm_cash: ['Paid same day', 'Usi din paise', 'اسی دن پیسے'],
  tm_stars: ['Good customers', 'Achay customers', 'اچھے گاہک'],
  tm_friday: ['Fridays off', 'Jumma chhutti', 'جمعے کی چھٹی'],
  no_light: ['Heavy work', 'Bhaari kaam', 'بھاری کام'],
  no_near: ['Too far', 'Bohat door', 'بہت دور'],
  no_short: ['Long hours', 'Zyada ghantay', 'زیادہ گھنٹے'],
  no_day: ['Ends late', 'Der tak kaam', 'دیر تک کام'],
  no_cash: ['Pays late', 'Paise late', 'پیسے دیر سے'],
  no_friday: ['On Friday', 'Jumme ko', 'جمعے کو'],
  no_terms: ['Not your terms', 'Shart poori nahi', 'شرط پوری نہیں'],
  sc_terms: ['Terms differ', 'Shartein alag', 'شرطیں الگ'],
  a_terms: ['Tell me what kind of work you want.', 'Batayein, kaisa kaam chahiye.', 'بتائیں، کیسا کام چاہیے۔'],
  tp_trust: ['Trust', 'Bharosa', 'بھروسہ'],
  tp_price: ['Price', 'Qeemat', 'قیمت'],
  why_this: ['Why this job?', 'Yeh kaam kyun?', 'یہ کام کیوں؟'],
  why_checked: ['I compared {n} customers', 'Maine {n} customers ka muqabla kiya', 'میں نے {n} گاہکوں کا موازنہ کیا'],
  why_others: ['Why not the other {n}?', 'Baqi {n} kyun nahi?', 'باقی {n} کیوں نہیں؟'],
  why_left: ['Why not this one', 'Yeh kyun nahi', 'یہ کیوں نہیں'],
  yes_pay: ['Pays the most', 'Sab se zyada paise', 'سب سے زیادہ پیسے'],
  yes_near: ['Closest, {n} km', 'Sab se qareeb, {n} km', 'سب سے قریب، {n} کلومیٹر'],
  yes_free: ['You are free then', 'Aap us waqt free hain', 'آپ اس وقت فارغ ہیں'],
  no_busy: ['No free time', 'Waqt nahi', 'وقت نہیں'],
  no_pay: ['Less money', 'Kam paise', 'کم پیسے'],
  no_far: ['Too far', 'Bohat door', 'بہت دور'],
  no_stars: ['Fewer stars', 'Kam sitaray', 'کم ستارے'],
  bz_salam: ['Salam!', 'Salam bhai!', 'سلام بھائی!'],
  bz_first: ['Is this fine?', 'Itna theek hai?', 'اتنا ٹھیک ہے؟'],
  bz_low: ['A little more!', 'Thora aur, bhai!', 'تھوڑا اور، بھائی!'],
  bz_worth: ['Good work costs this', 'Acha kaam, itna banta hai', 'اچھا کام، اتنا بنتا ہے'],
  bz_leave: ['Too much, I am off!', 'Bohat zyada! Main chala', 'بہت زیادہ! میں چلا'],
  bz_more: ['Fine, take this', 'Acha chalo, yeh lo', 'اچھا چلو، یہ لو'],
  bz_think: ['Hmm...', 'Hmm... sochta hoon', 'ہمم... سوچتا ہوں'],
  bz_asking: ['Asking {w}', '{w} se pooch raha hoon', '{w} سے پوچھ رہا ہوں'],
  bz_deal: ['Deal! Chai is ready', 'Sauda pakka! Chai tayyar', 'سودا پکا! چائے تیار'],
  bz_prices: ['Prices so far', 'Ab tak ki qeematein', 'اب تک کی قیمتیں'],
  agents_talking: ['Agents are talking', 'Agents ki baat', 'ایجنٹس کی بات'],
  agent_ready_c: ['Tell me what is broken. I will find a worker and agree the price.', 'Bataein kya kharab hai. Karigar bhi dhoondunga, qeemat bhi tay karunga.', 'بتائیں کیا خراب ہے۔ کاریگر بھی ڈھونڈوں گا، قیمت بھی طے کروں گا۔'],
  agent_watch_c: ['Watching over your job', 'Aap ke kaam par nazar hai', 'آپ کے کام پر نظر ہے'],
  listening: ['Listening…', 'Sun raha hoon…', 'سن رہا ہوں…'],
  type_here: ['Speak or type', 'Bolein ya likhein', 'بولیں یا لکھیں'],
  send: ['Send', 'Bhejein', 'بھیجیں'],
  mic_none: ['The mic does not work here. Tap a question.', 'Yahan mic nahi chalta. Neeche sawal dabayein.', 'یہاں مائیک نہیں چلتا۔ نیچے سوال دبائیں۔'],
  mic_blocked: ['The mic is not allowed. Allow it in the browser.', 'Mic ki ijazat nahi. Browser mein Allow dabayein.', 'مائیک کی اجازت نہیں۔ براؤزر میں Allow دبائیں۔'],
  mic_quiet: ['I did not hear you. Say it again.', 'Awaaz nahi aayi. Dobara bolein.', 'آواز نہیں آئی۔ دوبارہ بولیں۔'],
  a_hello_w: ['Ask me about work or money.', 'Kaam ya paison ka poochein.', 'کام یا پیسوں کا پوچھیں۔'],
  a_hello_c: ['What needs fixing?', 'Kya kaam karwana hai?', 'کیا کام کروانا ہے؟'],
  q_earned: ['How much for tomorrow?', 'Kal kitne paise bane?', 'کل کتنے پیسے بنے؟'],
  q_best: ['Any good job?', 'Koi acha kaam mila?', 'کوئی اچھا کام ملا؟'],
  q_off: ['I want tomorrow off', 'Kal chutti chahiye', 'کل چھٹی چاہیے'],
  q_target: ['I want Rs 2,000 a day', 'Rozana Rs 2,000 chahiye', 'روزانہ 2,000 روپے چاہیے'],
  q_painter: ['I need a painter tomorrow', 'Kal rang wala chahiye', 'کل رنگ والا چاہیے'],
  q_tap: ['My tap is leaking', 'Nal leak ho raha hai', 'نل لیک ہو رہا ہے'],
  q_status: ['What is my agent doing?', 'Agent kya kar raha hai?', 'ایجنٹ کیا کر رہا ہے؟'],
  a_earned: ['{rs} so far. {left} still to go.', 'Abhi {rs} hain. {left} baqi hain.', 'ابھی {rs} ہیں۔ {left} باقی ہیں۔'],
  a_earned_full: ['{rs}. Your day is full!', '{rs}. Dihari poori!', '{rs}۔ دیہاڑی پوری!'],
  a_best: ['Yes! A job at {rs}. See it.', 'Haan! {rs} wala kaam hai. Dekhein.', 'ہاں! {rs} والا کام ہے۔ دیکھیں۔'],
  a_no_best: ['Not yet. I am still talking to customers.', 'Abhi nahi. Customers se baat chal rahi hai.', 'ابھی نہیں۔ گاہکوں سے بات چل رہی ہے۔'],
  a_off: ['Done. No new work for tomorrow.', 'Theek hai. Kal naya kaam nahi loonga.', 'ٹھیک ہے۔ کل نیا کام نہیں لوں گا۔'],
  a_on: ['Good. I am looking for work.', 'Theek hai. Kaam dhoond raha hoon.', 'ٹھیک ہے۔ کام ڈھونڈ رہا ہوں۔'],
  a_target: ['Done. I will try for {rs} every day.', 'Theek hai. Roz {rs} ki koshish karunga.', 'ٹھیک ہے۔ روز {rs} کی کوشش کروں گا۔'],
  a_ngo: ['First the NGO will call you. Then I start.', 'Pehle NGO phone karegi. Phir main shuru karunga.', 'پہلے این جی او فون کرے گی۔ پھر میں شروع کروں گا۔'],
  a_draft: ['{w}, {d}, {at}. Please check it.', '{w}, {d}, {at}. Aik dafa dekh lein.', '{w}، {d}، {at}۔ ایک دفعہ دیکھ لیں۔'],
  a_no_job: ['No job yet. Tell me what you need.', 'Abhi koi kaam nahi. Bataein kya chahiye.', 'ابھی کوئی کام نہیں۔ بتائیں کیا چاہیے۔'],
  a_rating: ['You have {n} stars.', 'Aap ke {n} sitaray hain.', 'آپ کے {n} ستارے ہیں۔'],
  a_unclear: ['I did not understand. Tap a question.', 'Samajh nahi aaya. Neeche sawal dabayein.', 'سمجھ نہیں آیا۔ نیچے سوال دبائیں۔'],
  talking_n: ['Talking to {n} customers', '{n} customers se baat jaari', '{n} گاہکوں سے بات ہو رہی ہے'],
  talking_1: ['Talking to 1 customer', '1 customer se baat jaari', '1 گاہک سے بات ہو رہی ہے'],
  agent_looking: ['Looking for work for you', 'Aap ke liye kaam dhoond raha hai', 'آپ کے لیے کام ڈھونڈ رہا ہے'],
  agent_resting: ['Resting. You are off tomorrow.', 'Aaraam. Kal aap ki chutti hai.', 'آرام۔ کل آپ کی چھٹی ہے۔'],
  agent_done: ['Your day is full. Sleep well.', 'Din poora hai. Aaraam se soyein.', 'دن پورا ہے۔ آرام سے سوئیں۔'],
  agent_waits_ngo: ['Starts after the NGO checks you', 'NGO ki tasdeeq ke baad shuru hoga', 'این جی او کی تصدیق کے بعد شروع ہوگا'],
  best_found: ['Best match found', 'Best match mil gaya', 'سب سے بہتر مل گیا'],
  top_pick: ['Top pick', 'Top pick', 'پہلی پسند'],
  top_pick_is: ['Top pick: {w}', 'Top pick: {w}', 'پہلی پسند: {w}'],
  best_of_w: ['Best of {n} workers', '{n} karigaron mein sab se behtar', '{n} کاریگروں میں سب سے بہتر'],
  talking_w: ['Talking to {n} workers', '{n} karigaron se baat ho rahi hai', '{n} کاریگروں سے بات ہو رہی ہے'],
  talking_w1: ['Talking to 1 worker', '1 karigar se baat ho rahi hai', '1 کاریگر سے بات ہو رہی ہے'],
  sc_busy: ['No free time', 'Waqt nahi', 'وقت نہیں'],
  sc_refused: ['Not this time', 'Is baar nahi', 'اس بار نہیں'],
  st_talking: ['Talking', 'Baat jaari', 'بات جاری'],
  st_waiting: ['Waiting', 'Intezaar', 'انتظار'],
  st_low: ['Stopped', 'Rok diya', 'روک دیا'],
  st_agreed: ['Agreed', 'Maan gaye', 'مان گئے'],
  want_work: ['Want work tomorrow?', 'Kal kaam chahiye?', 'کل کام چاہیے؟'],
  yes: ['Yes', 'Haan', 'ہاں'],
  no: ['No', 'Nahi', 'نہیں'],
  ngo_check: ['The NGO will call you', 'NGO aap ko phone karegi', 'این جی او آپ کو فون کرے گی'],
  ngo_check_sub: ['After that you will get work.', 'Us ke baad kaam milega.', 'اس کے بعد کام ملے گا۔'],
  next_job: ['Next job confirmed', 'Agla kaam pakka', 'اگلا کام پکا'],
  news: ['News', 'Khabrein', 'خبریں'],
  no_news: ['Nothing new yet', 'Abhi kuch naya nahi', 'ابھی کچھ نیا نہیں'],

  see_all: ['See all', 'Sab dekhein', 'سب دیکھیں'],
  // the two lines under each news title
  d_booked_w: ['Your agent agreed the price and time. The customer said yes too.', 'Agent ne qeemat aur waqt tay kar liya. Customer ne bhi haan kar di.', 'ایجنٹ نے قیمت اور وقت طے کر لیا۔ گاہک نے بھی ہاں کر دی۔'],
  d_booked_c: ['The price is fixed. Pay after the work is done.', 'Qeemat tay hai. Paise kaam ke baad dein.', 'قیمت طے ہے۔ پیسے کام کے بعد دیں۔'],
  d_paid: ['The money is yours. This job is now on your Hunar Card.', 'Paise aap ke hue. Yeh kaam Hunar Card par aa gaya.', 'پیسے آپ کے ہوئے۔ یہ کام ہنر کارڈ پر آ گیا۔'],
  d_review: ['Good stars bring better jobs. See them on your card.', 'Achay sitaray, behtar kaam. Apne card par dekhein.', 'اچھے ستارے، بہتر کام۔ اپنے کارڈ پر دیکھیں۔'],
  d_unsafe: ['Someone asked you to come alone at night. You are safe.', 'Raat ko akele bulaya ja raha tha. Aap mehfooz hain.', 'رات کو اکیلے بلایا جا رہا تھا۔ آپ محفوظ ہیں۔'],
  d_found: ['See his Hunar Card, then say yes or no.', 'Hunar Card dekhein, phir haan ya nahi karein.', 'ہنر کارڈ دیکھیں، پھر ہاں یا نہیں کریں۔'],
  d_change: ['Your agent is already talking to the next worker.', 'Agent agle karigar se baat kar raha hai.', 'ایجنٹ اگلے کاریگر سے بات کر رہا ہے۔'],
  d_arrived: ['Show him the work. Pay only when it is done.', 'Kaam dikha dein. Paise kaam ke baad dein.', 'کام دکھا دیں۔ پیسے کام کے بعد دیں۔'],
  d_finished: ['Check the work, pay, then give stars.', 'Kaam dekhein, paise dein, phir sitaray dein.', 'کام دیکھیں، پیسے دیں، پھر ستارے دیں۔'],
  d_rated: ['Good stars help you find workers faster.', 'Achay sitaron se karigar jaldi milta hai.', 'اچھے ستاروں سے کاریگر جلدی ملتا ہے۔'],

  // customer ratings
  new_customer: ['New customer', 'Naya customer', 'نیا گاہک'],
  pays_on_time: ['Pays on time', 'Waqt par paise', 'وقت پر پیسے'],
  jobs_given: ['{n} jobs given', '{n} kaam diye', '{n} کام دیے'],
  how_was_customer: ['How was {c}?', '{c} kaise thay?', '{c} کیسے تھے؟'],
  you_rated: ['You gave {n} stars', 'Aap ne {n} sitaray diye', 'آپ نے {n} ستارے دیے'],
  n_got_rated: ['{w} gave you {n} stars', '{w} ne {n} sitaray diye', '{w} نے {n} ستارے دیے'],
  workers_say: ['Workers say', 'Karigar kehte hain', 'کاریگر کہتے ہیں'],
  customer: ['Customer', 'Customer', 'گاہک'],
  customer_card: ['Customer Card', 'Customer Card', 'گاہک کارڈ'],
  new_short: ['New', 'Naya', 'نیا'],
  jobs_given_l: ['jobs given', 'kaam diye', 'کام دیے'],
  ratings_l: ['ratings', 'ratings', 'ریٹنگز'],
  cr3: ['The money came two days late.', 'Paise do din baad mile.', 'پیسے دو دن بعد ملے۔'],
  cr1: ['Paid the same day.', 'Usi din paise diye.', 'اسی دن پیسے دیے۔'],
  cr2: ['Spoke with respect. Gave tea.', 'Izzat se baat ki. Chai pilayi.', 'عزت سے بات کی۔ چائے پلائی۔'],

  // worker alerts
  best_job: ['Best job found', 'Behtareen kaam muyassar', 'بہترین کام میسر'],
  want_it: ['Want to do it?', 'Karna hai?', 'کرنا ہے؟'],
  ask_hours: ['How many hours will you work?', 'Aap kitne ghantay kaam karenge?', 'آپ کتنے گھنٹے کام کریں گے؟'],
  sum_up: ['{h} of work. You get {rs}. Shall I confirm?', '{h} ka kaam. Aap ko {rs} milenge. Pakka karun?', '{h} کا کام۔ آپ کو {rs} ملیں گے۔ پکا کروں؟'],
  asking_customer: ['I am asking the customer. I will tell you.', 'Main customer se pooch raha hoon. Aap ko bata dunga.', 'میں گاہک سے پوچھ رہا ہوں۔ آپ کو بتا دوں گا۔'],
  refused_say: ['OK. I will look for other work.', 'Theek hai. Main aur kaam dhoondta hoon.', 'ٹھیک ہے۔ میں اور کام ڈھونڈتا ہوں۔'],
  answer_by_voice: ['Answer by voice', 'Bol kar jawab dein', 'بول کر جواب دیں'],
  no_mic_btn: ['The mic does not work here. Use the buttons.', 'Yahan mic nahi chalta. Neeche button dabayein.', 'یہاں مائیک نہیں چلتا۔ نیچے بٹن دبائیں۔'],
  see_job: ['See the job', 'Kaam dekhein', 'کام دیکھیں'],
  low_blocked: ['We blocked a low offer', 'Aik kam paison wali offer rok di', 'ایک کم پیسوں والی آفر روک دی'],
  low_blocked_sub: ['{a} offered. Fair is {f}.', '{a} de rahe thay. Sahi {f} hai.', '{a} دے رہے تھے۔ صحیح {f} ہے۔'],
  unsafe_blocked: ['We stopped an unsafe job', 'Aik khatarnaak kaam rok diya', 'ایک خطرناک کام روک دیا'],
  w_booked: ['Job confirmed: {rs}', 'Kaam pakka: {rs}', 'کام پکا: {rs}'],
  w_cancelled: ['Customer cancelled', 'Customer ne mana kar diya', 'گاہک نے منع کر دیا'],
  w_cancelled_sub: ['Your agent is finding other work.', 'Agent doosra kaam dhoond raha hai.', 'ایجنٹ دوسرا کام ڈھونڈ رہا ہے۔'],
  w_other: ['Customer chose someone else', 'Customer ne kisi aur ko chuna', 'گاہک نے کسی اور کو چنا'],
  w_paid: ['You got {rs}', '{rs} mil gaye', '{rs} مل گئے'],
  w_review: ['You got {n} stars', '{n} sitaray milay', '{n} ستارے ملے'],

  // offer
  accept: ['Yes, I will do it', 'Haan, karunga', 'ہاں، کروں گا'],
  refuse: ['No, I won’t', 'Nahi karunga', 'نہیں کروں گا'],
  offer_gone: ['This job is gone', 'Yeh kaam ab nahi raha', 'یہ کام اب نہیں رہا'],
  offer_gone_sub: ['Your agent is finding another.', 'Agent doosra dhoond raha hai.', 'ایجنٹ دوسرا ڈھونڈ رہا ہے۔'],
  job_confirmed: ['Job confirmed!', 'Kaam pakka!', 'کام پکا!'],
  day_full_big: ['Poori dihari!', 'Poori dihari!', 'پوری دیہاڑی!'],
  ok: ['OK', 'Theek hai', 'ٹھیک ہے'],

  // worker work
  no_work_yet: ['No work yet', 'Abhi kaam nahi', 'ابھی کام نہیں'],
  no_work_sub: ['Your agent is looking. We will tell you.', 'Agent dhoond raha hai. Hum bata denge.', 'ایجنٹ ڈھونڈ رہا ہے۔ ہم بتا دیں گے۔'],
  call: ['Call', 'Phone', 'فون'],
  map: ['Map', 'Raasta', 'راستہ'],
  arrived: ['I have arrived', 'Main pohanch gaya', 'میں پہنچ گیا'],
  finished: ['Work is done', 'Kaam ho gaya', 'کام ہو گیا'],
  cant_go: ['I cannot go', 'Nahi ja sakta', 'نہیں جا سکتا'],
  sure_cancel: ['Cancel this job?', 'Kaam cancel karein?', 'کام کینسل کریں؟'],
  yes_cancel: ['Yes, cancel', 'Haan, cancel', 'ہاں، کینسل'],
  no_keep: ['No, keep it', 'Nahi, rehne dein', 'نہیں، رہنے دیں'],
  got_money: ['Did you get {rs}?', '{rs} mil gaye?', '{rs} مل گئے؟'],
  yes_got: ['Yes, got it', 'Haan, mil gaye', 'ہاں، مل گئے'],
  no_got: ['No', 'Nahi milay', 'نہیں ملے'],
  wait_money: ['Waiting for payment', 'Paison ka intezaar', 'پیسوں کا انتظار'],
  no_money_help: ['The NGO will help you', 'NGO aap ki madad karegi', 'این جی او آپ کی مدد کرے گی'],
  call_ngo: ['Call the NGO', 'NGO ko phone', 'این جی او کو فون'],
  ph_booked: ['Confirmed', 'Pakka', 'پکا'],
  ph_working: ['Working', 'Kaam jaari', 'کام جاری'],
  ph_finished: ['Work done', 'Kaam ho gaya', 'کام ہو گیا'],
  ph_paid: ['Paid', 'Paise mil gaye', 'پیسے مل گئے'],
  go_tomorrow: ['Test: jump to the work day', 'Test: kaam ke din par jayein', 'ٹیسٹ: کام کے دن پر جائیں'],
  today: ['Today', 'Aaj', 'آج'],
  empty_slot: ['Agent is looking', 'Agent dhoond raha hai', 'ایجنٹ ڈھونڈ رہا ہے'],

  // hunar card
  hunar_card: ['Hunar Card', 'Hunar Card', 'ہنر کارڈ'],
  ngo_ok: ['Checked by NGO', 'NGO se tasdeeq', 'این جی او سے تصدیق'],
  ngo_wait: ['NGO check pending', 'NGO tasdeeq baqi', 'این جی او تصدیق باقی'],
  jobs_done: ['jobs done', 'kaam kiye', 'کام کیے'],
  stars: ['stars', 'sitaray', 'ستارے'],
  skills: ['Skills', 'Hunar', 'ہنر'],
  reviews: ['Customers say', 'Customers kehte hain', 'گاہک کہتے ہیں'],
  no_reviews: ['After your first job, praise shows here.', 'Pehle kaam ke baad tareef yahan aayegi.', 'پہلے کام کے بعد تعریف یہاں آئے گی۔'],
  ladder: ['Going up', 'Taraqqi', 'ترقی'],
  l1: ['Labourer', 'Mazdoor', 'مزدور'],
  l2: ['Helper', 'Helper', 'ہیلپر'],
  l3: ['Skilled', 'Karigar', 'کاریگر'],
  l4: ['Team leader', 'Ustaad', 'استاد'],
  r1: ['Clean work. Came on time.', 'Saaf kaam. Waqt par aaye.', 'صاف کام۔ وقت پر آئے۔'],
  r2: ['Very honest man.', 'Bohat imaandaar.', 'بہت ایماندار۔'],

  // customer home
  what_need: ['What needs fixing?', 'Kya kaam hai?', 'کیا کام ہے؟'],
  take_photo: ['Take a photo', 'Photo lein', 'فوٹو لیں'],
  or_choose: ['Or choose the work', 'Ya kaam chunein', 'یا کام چنیں'],
  your_job: ['Your job', 'Aap ka kaam', 'آپ کا کام'],
  c_talking: ['Your agent is talking to workers', 'Agent karigaron se baat kar raha hai', 'ایجنٹ کاریگروں سے بات کر رہا ہے'],
  c_offer: ['{w} is ready for {rs}', '{w} {rs} mein tayyar hai', '{w} {rs} میں تیار ہے'],
  c_wait_hours: ['{w} is checking how long it will take', '{w} dekh raha hai kitna waqt lagega', '{w} دیکھ رہا ہے کتنا وقت لگے گا'],
  c_wait_hours_sub: ['Then you see the full price and say yes or no.', 'Phir poori qeemat dekh kar haan ya nahi karein.', 'پھر پوری قیمت دیکھ کر ہاں یا نہیں کریں۔'],
  c_booked: ['{w} is coming {d}', '{w} {d} aayega', '{w} {d} آئے گا'],
  c_working: ['{w} is working', '{w} kaam kar raha hai', '{w} کام کر رہا ہے'],
  c_finished: ['Work is done. Pay {rs}', 'Kaam ho gaya. {rs} dein', 'کام ہو گیا۔ {rs} دیں'],
  c_paid: ['Job complete', 'Kaam mukammal', 'کام مکمل'],
  c_none: ['No worker is free then', 'Us waqt koi karigar nahi', 'اس وقت کوئی کاریگر نہیں'],
  c_none_sub: ['Try another time.', 'Doosra waqt chunein.', 'دوسرا وقت چنیں۔'],
  c_cancelled: ['Cancelled', 'Cancel ho gaya', 'کینسل ہو گیا'],
  change_time: ['Change time', 'Waqt badlein', 'وقت بدلیں'],

  // customer news
  n_worker_no: ['{w} said no. Finding another.', '{w} ne mana kiya. Doosra dhoond rahe hain.', '{w} نے منع کیا۔ دوسرا ڈھونڈ رہے ہیں۔'],
  n_worker_cancelled: ['{w} cannot come. Finding another.', '{w} nahi aa sakta. Doosra dhoond rahe hain.', '{w} نہیں آ سکتا۔ دوسرا ڈھونڈ رہے ہیں۔'],
  n_arrived: ['{w} has arrived', '{w} pohanch gaya', '{w} پہنچ گیا'],
  n_post_stopped: ['Unsafe job stopped', 'Khatarnaak kaam roka gaya', 'خطرناک کام روکا گیا'],
  n_price_stopped: ['Low price stopped', 'Kam qeemat roki gayi', 'کم قیمت روکی گئی'],
  no_jobs: ['No jobs yet', 'Abhi koi kaam nahi', 'ابھی کوئی کام نہیں'],

  // photo
  choose_photo: ['Photo of the work', 'Kaam ki photo', 'کام کی فوٹو'],
  open_camera: ['Open camera', 'Camera kholein', 'کیمرہ کھولیں'],
  sample_photos: ['Or try a sample', 'Ya namoona dekhein', 'یا نمونہ دیکھیں'],
  reading: ['Looking at your photo', 'Photo dekh rahe hain', 'فوٹو دیکھ رہے ہیں'],
  photo_unsure: ['What work is this?', 'Yeh kaunsa kaam hai?', 'یہ کون سا کام ہے؟'],
  photo_unsure_sub: ['The photo was not clear to us.', 'Photo se samajh nahi aayi.', 'فوٹو سے سمجھ نہیں آئی۔'],
  photo_bad: ['This file is not a photo. Try again.', 'Yeh photo nahi hai. Dobara lein.', 'یہ فوٹو نہیں ہے۔ دوبارہ لیں۔'],
  is_right: ['Is this right?', 'Kya yeh theek hai?', 'کیا یہ ٹھیک ہے؟'],
  need_a: ['You need a {w}', '{w} chahiye', '{w} چاہیے'],
  change: ['Change', 'Badlein', 'بدلیں'],
  extras: ['Anything extra?', 'Kuch aur?', 'کچھ اور؟'],
  careful: ['Be careful', 'Ehtiyaat', 'احتیاط'],

  // price
  fair_price: ['Fair price', 'Sahi qeemat', 'صحیح قیمت'],
  total_later: ['The worker says how many hours. You see the full price before you say yes.', 'Kitne ghantay, yeh karigar batayega. Haan karne se pehle poori qeemat dikhegi.', 'کتنے گھنٹے، یہ کاریگر بتائے گا۔ ہاں کرنے سے پہلے پوری قیمت دکھے گی۔'],
  why: ['Why this price?', 'Yeh qeemat kyun?', 'یہ قیمت کیوں؟'],
  p_base: ['1 hour of work', '1 ghantay ka kaam', '1 گھنٹے کا کام'],
  p_skill: ['Skilled worker', 'Hunarmand karigar', 'ہنرمند کاریگر'],
  most_pay: ['Most you will pay an hour', 'Aik ghantay ka zyada se zyada?', 'ایک گھنٹے کا زیادہ سے زیادہ؟'],
  below_min: ['Below fair minimum', 'Sahi qeemat se kam', 'صحیح قیمت سے کم'],
  below_min_sub: ['Lowest fair price is {rs}. No worker saw your offer.', 'Kam se kam sahi qeemat {rs} hai. Kisi karigar ne yeh offer nahi dekhi.', 'کم سے کم صحیح قیمت {rs} ہے۔ کسی کاریگر نے یہ آفر نہیں دیکھی۔'],
  use_fair: ['Use {rs}', '{rs} theek hai', '{rs} ٹھیک ہے'],
  less: ['Less', 'Kam', 'کم'],
  more: ['More', 'Zyada', 'زیادہ'],

  // where
  where: ['Where to come?', 'Kahan aana hai?', 'کہاں آنا ہے؟'],
  use_here: ['Use where I am now', 'Main jahan hoon, wahin', 'میں جہاں ہوں، وہیں'],
  finding: ['Finding you', 'Jagah dhoond rahe hain', 'جگہ ڈھونڈ رہے ہیں'],
  found_here: ['We have your place', 'Aap ki jagah mil gayi', 'آپ کی جگہ مل گئی'],
  no_place: ['Location is off. Tap your area on the map.', 'Location band hai. Naqshe par apna ilaqa dabayein.', 'لوکیشن بند ہے۔ نقشے پر اپنا علاقہ دبائیں۔'],
  choose_area: ['Or tap your area', 'Ya apna ilaqa dabayein', 'یا اپنا علاقہ دبائیں'],
  house: ['House, street or a landmark', 'Ghar, gali ya koi nishaani', 'گھر، گلی یا کوئی نشانی'],
  house_ph: ['Example: next to the mosque', 'Jaise: masjid ke saath', 'جیسے: مسجد کے ساتھ'],
  house_need: ['Write or say the house or a landmark.', 'Ghar ya koi nishaani likhein ya bolein.', 'گھر یا کوئی نشانی لکھیں یا بولیں۔'],
  after_yes: ['Full address after the job is confirmed', 'Poora pata kaam pakka hone par', 'پورا پتہ کام پکا ہونے پر'],
  only_worker: ['Only the worker you confirm will see this.', 'Yeh sirf woh karigar dekhega jise aap pakka karein.', 'یہ صرف وہ کاریگر دیکھے گا جسے آپ پکا کریں۔'],
  pin_place: ['Place on the map', 'Naqshe par jagah', 'نقشے پر جگہ'],
  ar_shehar: ['Walled City', 'Androon Shehar', 'اندرون شہر'],
  ar_shalimar: ['Shalimar', 'Shalimar', 'شالیمار'],
  ar_iqbal: ['Iqbal Town', 'Iqbal Town', 'اقبال ٹاؤن'],
  ar_gulberg: ['Gulberg', 'Gulberg', 'گلبرگ'],
  ar_cantt: ['Cantt', 'Cantt', 'کینٹ'],
  ar_model: ['Model Town', 'Model Town', 'ماڈل ٹاؤن'],
  ar_johar: ['Johar Town', 'Johar Town', 'جوہر ٹاؤن'],
  ar_dha: ['DHA', 'DHA', 'ڈی ایچ اے'],
  ar_wapda: ['Wapda Town', 'Wapda Town', 'واپڈا ٹاؤن'],

  // when
  when: ['When?', 'Kab aaye?', 'کب آئے؟'],
  note: ['Tell the worker something', 'Karigar ko kuch batana hai?', 'کاریگر کو کچھ بتانا ہے؟'],
  note_ph: ['Not needed. Example: 2nd floor', 'Zaroori nahi. Jaise: doosri manzil', 'ضروری نہیں۔ جیسے: دوسری منزل'],
  speak: ['Speak', 'Bolein', 'بولیں'],
  send_agent: ['Send my agent', 'Agent ko bhejein', 'ایجنٹ کو بھیجیں'],
  checking: ['Checking', 'Dekh rahe hain', 'دیکھ رہے ہیں'],

  // guardian
  stopped: ['We stopped this job', 'Yeh kaam rok diya', 'یہ کام روک دیا'],
  stopped_sub: ['It is not safe for the worker. No worker saw it.', 'Karigar ke liye mehfooz nahi. Kisi ne nahi dekha.', 'کاریگر کے لیے محفوظ نہیں۔ کسی نے نہیں دیکھا۔'],
  g_alone: ['Asked to come alone', 'Akele bulaya', 'اکیلے بلایا'],
  g_night: ['And at night', 'Aur raat ko', 'اور رات کو'],
  g_later: ['Payment later', 'Paise baad mein', 'پیسے بعد میں'],
  fix_it: ['Make it safe', 'Mehfooz banayein', 'محفوظ بنائیں'],
  fix_sub: ['Not alone, and paid the same day.', 'Akele nahi, aur paise usi din.', 'اکیلے نہیں، اور پیسے اسی دن۔'],
  edit_self: ['Change it myself', 'Khud badlein', 'خود بدلیں'],

  // negotiation
  agent_working: ['Your agent is working', 'Agent kaam kar raha hai', 'ایجنٹ کام کر رہا ہے'],
  can_close: ['You can close the app. We will tell you.', 'App band kar dein. Hum bata denge.', 'ایپ بند کر دیں۔ ہم بتا دیں گے۔'],
  agent_of: ['{w}\'s agent', '{w} ka agent', '{w} کا ایجنٹ'],
  cancel_job: ['Cancel job', 'Kaam cancel karein', 'کام کینسل کریں'],

  // approve
  worker_found: ['Worker found', 'Karigar mil gaya', 'کاریگر مل گیا'],
  see_card: ['See Hunar Card', 'Hunar Card dekhein', 'ہنر کارڈ دیکھیں'],
  how_pay: ['How will you pay?', 'Paise kaise denge?', 'پیسے کیسے دیں گے؟'],
  pay_after: ['Pay after the work', 'Kaam ke baad dein', 'کام کے بعد دیں'],
  cash: ['Cash', 'Cash', 'نقد'],
  jazzcash: ['JazzCash', 'JazzCash', 'جاز کیش'],
  online: ['Online', 'Online', 'آن لائن'],
  which_app: ['Which app?', 'Kaun si app?', 'کون سی ایپ؟'],
  easypaisa: ['Easypaisa', 'Easypaisa', 'ایزی پیسہ'],
  confirm: ['Confirm', 'Pakka karein', 'پکا کریں'],
  someone_else: ['Someone else', 'Koi aur', 'کوئی اور'],

  // pay and review
  pay_cash: ['Give {rs} to {w}', '{w} ko {rs} dein', '{w} کو {rs} دیں'],
  i_paid: ['I gave the cash', 'Paise de diye', 'پیسے دے دیے'],
  pay_with: ['Pay with {p}', '{p} se dein', '{p} سے دیں'],
  paying: ['Paying', 'Paise ja rahe hain', 'پیسے جا رہے ہیں'],
  wait_confirm: ['Waiting for {w} to say he got it', '{w} ki tasdeeq ka intezaar', '{w} کی تصدیق کا انتظار'],
  not_got: ['{w} says he did not get the money', '{w} ko paise nahi milay', '{w} کو پیسے نہیں ملے'],
  how_was: ['How was the work?', 'Kaam kaisa tha?', 'کام کیسا تھا؟'],
  star_n: ['{n} stars', '{n} sitaray', '{n} ستارے'],
  thanks: ['Thank you!', 'Shukriya!', 'شکریہ!'],
  again_q: ['Call {w} again?', '{w} ko phir bulayein?', '{w} کو پھر بلائیں؟'],
  every_week: ['Every week', 'Har haftay', 'ہر ہفتے'],
  every_month: ['Every month', 'Har maheenay', 'ہر مہینے'],
  not_now: ['Not now', 'Abhi nahi', 'ابھی نہیں'],
  repeat_set: ['{w} will come again', '{w} phir aayega', '{w} پھر آئے گا'],

  // me
  help: ['Help', 'Madad', 'مدد'],
  sign_out: ['Sign out', 'Bahar jayein', 'باہر جائیں'],
  offline: ['No internet. Your agent is still working.', 'Internet nahi. Agent kaam kar raha hai.', 'انٹرنیٹ نہیں۔ ایجنٹ کام کر رہا ہے۔'],
  offline_try: ['No internet. Try again.', 'Internet nahi. Dobara koshish karein.', 'انٹرنیٹ نہیں۔ دوبارہ کوشش کریں۔'],
  swipe_open: ['Tap to open', 'Kholne ke liye dabayein', 'کھولنے کے لیے دبائیں'],
} satisfies Record<string, Row>

export type Key = keyof typeof S
export type Vars = Record<string, string | number>
const COL: Record<Lang, 0 | 1 | 2> = { en: 0, roman: 1, ur: 2 }

export function tr(lang: Lang, key: Key, v: Vars = {}): string {
  return S[key][COL[lang]].replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
}
export const pick = (lang: Lang, r: readonly [string, string, string]) => r[COL[lang]]

export interface T {
  (key: Key, v?: Vars): string
  lang: Lang
  quiet: boolean // does not remember its words for reading aloud
  rs(n: number): string
  rate(n: number): string // an hourly price
  hours(n: number): string
  pick(r: readonly [string, string, string]): string
}
/** Remembers the same words in Roman Urdu and Urdu, so what is on the screen can be read aloud by whichever voice the phone has. */
type Twin = Record<'roman' | 'ur', string>
const twins = new Map<string, Twin>()
const keep = (shown: string, x: Twin) => { twins.set(shown, x); return shown }
export function twinOf(text: string, as: Lang): string {
  if (as === 'en') return text
  const x = twins.get(text)
  if (x) return x[as]
  // a sentence put together from several pieces: swap each piece, longest first
  const found = [...twins].filter(([k, v]) => k.length > 1 && v[as] !== k && text.includes(k)).sort((a, b) => b[0].length - a[0].length)
  const parts: string[] = []
  let left = text
  for (const [k, v] of found) left = left.replace(new RegExp(`(?<![\\p{L}\\p{M}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'gu'), () => `\u0001${parts.push(v[as]) - 1}\u0002`)
  return left.replace(/\u0001(\d+)\u0002/g, (_, i) => parts[+i])
}
/** For words built outside this file, such as dates. */
export function twinned<A extends unknown[]>(f: (t: T, ...a: A) => string): (t: T, ...a: A) => string {
  return (t, ...a) => (t.lang === 'en' || t.quiet ? f(t, ...a) : keep(f(t, ...a), { roman: f(makeT('roman', true), ...a), ur: f(makeT('ur', true), ...a) }))
}

export function makeT(lang: Lang, quiet = false): T {
  const say = (k: Key, v?: Vars) => {
    const shown = tr(lang, k, v)
    if (quiet || lang === 'en') return shown
    const inLang = (l: 'roman' | 'ur') => tr(l, k, v && Object.fromEntries(Object.entries(v).map(([n, x]) => [n, typeof x === 'string' ? twinOf(x, l) : x])))
    return keep(shown, { roman: inLang('roman'), ur: inLang('ur') })
  }
  const t = say as T
  Object.defineProperty(t, 'lang', { value: lang }); Object.defineProperty(t, 'quiet', { value: quiet })
  t.rs = n => say('rs', { n: n.toLocaleString('en-US') })
  t.rate = n => say('rate', { rs: t.rs(n) })
  t.hours = n => (n === 1 ? say('hours_1') : say('hours_n', { n }))
  t.pick = r => (quiet || lang === 'en' ? pick(lang, r) : keep(pick(lang, r), { roman: r[1], ur: r[2] }))
  return t
}
