# Field Staff Tracker — Setup Guide

Ye app 4 files ka system hai:
- `index.html` — landing page (employee ya admin choose karne ke liye)
- `employee.html` + `employee.js` — field staff ke liye (punch in/out, location)
- `admin.html` + `admin.js` — aapke (owner) liye dashboard
- `firebase-config.js` — yahan aapki Firebase details jaani hain
- `firestore.rules` — database security rules
- `style.css` — design

**Zaroori:** Location wala kaam (GPS) sirf HTTPS par chalta hai, seedha file double-click karke browser me kholne se GPS kaam nahi karega. Isliye neeche diye steps se Firebase Hosting par deploy karna hoga — ye bhi free hai.

---

## Step 1 — Firebase Project Banayein

1. https://console.firebase.google.com par jayein, Google account se login karein
2. "Add Project" par click karein, naam dein (jaise `mera-lab-tracker`), continue karein
3. Google Analytics ka option aayega — "Enable" ki zaroorat nahi, skip kar sakte hain
4. Project create hone do

## Step 2 — Authentication Enable Karein

1. Left menu me "Build" > "Authentication" par jayein
2. "Get Started" click karein
3. "Sign-in method" tab me "Email/Password" ko enable karein aur Save karein

## Step 3 — Firestore Database Banayein

1. Left menu me "Build" > "Firestore Database" par jayein
2. "Create Database" click karein
3. "Start in production mode" chunein, apne najdiki region (jaise `asia-south1 (Mumbai)`) select karein
4. Database ban jaane ke baad, "Rules" tab par jayein
5. Wahan jo default rules likhi hain unhe hata kar, is project ke `firestore.rules` file ka poora content copy-paste kar dein aur "Publish" dabayein

## Step 4 — App ko Firebase se Connect Karein

1. Project Overview page par jayein (home icon), "</>" (Web) icon par click karein
2. App ka nickname dein (jaise "Field Tracker Web"), "Register app" click karein
3. Jo `firebaseConfig = {...}` code dikhega, usse copy karein
4. Is project ki `firebase-config.js` file kholein, aur `YAHAN_...` waali sab values ko apni actual values se replace kar dein
5. Save kar dein

## Step 5 — Deploy Karna (Firebase Hosting)

Apne computer me ye chahiye: [Node.js](https://nodejs.org) install hona chahiye.

Terminal/Command Prompt kholein aur ye commands chalayein:

```bash
npm install -g firebase-tools
firebase login
```

Ab is project ke folder ke andar jayein (jahan `index.html` hai) aur:

```bash
firebase init hosting
```

- "Use an existing project" chunein, apna project select karein
- "What do you want to use as your public directory?" — yahan `.` (dot, matlab current folder) type karein
- "Configure as a single-page app?" — **No** likhein
- "Set up automatic builds with GitHub?" — **No** likhein
- Agar `index.html` overwrite karne ko poochhe — **No** likhein (apni file already hai)

Ab deploy karein:

```bash
firebase deploy
```

Terminal me ek "Hosting URL" milega, jaise `https://mera-lab-tracker.web.app` — yahi link aapke employees ko bhejni hai.

*(Jab bhi aap files me koi badlaav karein, dobara `firebase deploy` chalana hoga.)*

## Step 6 — Apna Admin Account Banayein

1. Firebase Console > Authentication > Users tab me jayein
2. "Add User" par click karein, apna email aur password dalein — ye aapka (owner) login hoga
3. Us user ki **UID** copy kar lein (list me dikhegi)
4. Firebase Console > Firestore Database > "Start collection" karein
   - Collection ID: `employees`
   - Document ID: **wahi UID paste karein jo copy kiya tha**
   - Fields add karein:
     - `name` (string) — apna naam
     - `isAdmin` (boolean) — `true`
     - `dailyRate` (number) — `0`
5. Save karein

Ab `https://aapka-link.web.app/admin.html` kholkar login karein — dashboard khul jayega.

## Step 7 — Employees Add Karna

Har employee ke liye:

1. Firebase Console > Authentication > "Add User" — us employee ka email aur ek password set karein (unhe bata dein)
2. Uski UID copy karein
3. Admin Dashboard (`admin.html`) me login karke "Employees" tab me jayein
4. Naam, UID (paste karein), phone, daily rate bharein
5. Map par click karke unki duty area (clinic/lab jaha jaana hai) set karein, radius set karein (default 500 meter)
6. "Employee Save Karein" dabayein

Employee ko `https://aapka-link.web.app/employee.html` link bhej dein — wahi unka login hai.

---

## App Kaise Use Hoga

**Employee:**
- Link kholein, login karein, "Punch In" dabayein → duty shuru, location capture hone lagegi
- Kaam khatam hone par "Punch Out" dabayein
- Duty ke dauran app screen par khula rakhna hai (background me GPS band ho jaata hai agar app close kiya)

**Aap (Admin):**
- "Live Map" tab me sab employees ki current location aur zone se bahar hai ya nahi, dikhega
- "Attendance" tab me date range daalkar poori report dekh sakte hain
- "Salary" tab me date range daalkar automatic salary calculate hogi (Daily Rate × Present Days), CSV download bhi kar sakte hain
- "Employees" tab me naye employee add ya edit kar sakte hain

---

## Important Limitations (Jaan lein)

- **Background tracking:** Browser-based app hone ki wajah se, agar employee app band kar de ya screen off kare to GPS update rukk jaata hai. Agar 100% background tracking chahiye chahe app band ho, us case me native Android app banani padegi (Kotlin/Java ya Flutter me) — abhi ye website-jaisi app hai jo aasan aur free hai lekin ye ek limitation hai.
- **Free tier limits:** Firebase free plan (Spark) me roz ek limit tak reads/writes free hain — chhoti team (10-50 employees) ke liye ye kaafi zyada hai, paisa lagne ki zaroorat nahi padegi shuru me.
- **Legal:** Employees se likhit consent lena zaroori hai ki duty hours me unki location track hogi (appointment letter/policy me likhein).
- **Composite Index error:** Agar "Attendance" ya "Salary" report chalate waqt console me ek link wala error aaye ("The query requires an index") — us link par click karke "Create Index" dabayein, 1-2 minute me ban jaayega, phir dobara try karein. Ye Firestore ka normal, one-time setup step hai.

---

## Agar Kuch Aage Badhana Ho

- Employee photo verification (punch in/out ke waqt selfie)
- Overtime calculation
- WhatsApp/SMS alert jab koi zone se bahar jaye
- Native Android app (asli background tracking ke liye)

Ye sab is base par add kiya ja sakta hai jab chahein.
