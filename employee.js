// ============================================================
// EMPLOYEE APP LOGIC
// ============================================================

let currentUser = null;
let employeeData = null;
let todayDocId = null;
let pingInterval = null;
let timerInterval = null;
let punchInMs = null;

const PING_EVERY_MS = 5 * 60 * 1000; // हर 5 मिनट में location भेजो
const EARTH_RADIUS_M = 6371000;

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Is device/browser me location support nahi hai"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

// ---------------- AUTH ----------------

document.getElementById("loginBtn").addEventListener("click", async () => {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const errEl = document.getElementById("loginError");
  errEl.textContent = "";
  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (e) {
    errEl.textContent = "Login fail hua: " + e.message;
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  if (pingInterval) clearInterval(pingInterval);
  if (timerInterval) clearInterval(timerInterval);
  auth.signOut();
});

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    currentUser = null;
    document.getElementById("loginView").style.display = "block";
    document.getElementById("appView").style.display = "none";
    document.getElementById("logoutBtn").style.display = "none";
    document.getElementById("userLabel").textContent = "Not logged in";
    return;
  }
  currentUser = user;
  const empDoc = await db.collection("employees").doc(user.uid).get();
  if (!empDoc.exists) {
    document.getElementById("loginError").textContent =
      "Aapka employee profile nahi mila. Owner/admin se apna account setup karwayein.";
    auth.signOut();
    return;
  }
  employeeData = empDoc.data();
  document.getElementById("loginView").style.display = "none";
  document.getElementById("appView").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-flex";
  document.getElementById("userLabel").textContent = employeeData.name || user.email;

  await loadTodayStatus();
  await loadRecentHistory();
});

// ---------------- TODAY STATUS ----------------

async function loadTodayStatus() {
  todayDocId = `${currentUser.uid}_${todayStr()}`;
  const docSnap = await db.collection("attendance").doc(todayDocId).get();

  document.getElementById("offDutyPanel").style.display = "none";
  document.getElementById("onDutyPanel").style.display = "none";
  document.getElementById("doneTodayPanel").style.display = "none";

  if (!docSnap.exists) {
    document.getElementById("offDutyPanel").style.display = "block";
    return;
  }

  const data = docSnap.data();
  if (data.punchInTime && !data.punchOutTime) {
    // currently on duty
    punchInMs = data.punchInTime.toMillis();
    document.getElementById("onDutyPanel").style.display = "block";
    document.getElementById("punchInTimeLabel").textContent = new Date(punchInMs).toLocaleTimeString("en-IN");
    startTimer();
    startLocationPings();
  } else if (data.punchInTime && data.punchOutTime) {
    document.getElementById("doneTodayPanel").style.display = "block";
    document.getElementById("doneInTime").textContent = new Date(data.punchInTime.toMillis()).toLocaleTimeString("en-IN");
    document.getElementById("doneOutTime").textContent = new Date(data.punchOutTime.toMillis()).toLocaleTimeString("en-IN");
    const hrs = Math.floor(data.totalMinutes / 60);
    const mins = data.totalMinutes % 60;
    document.getElementById("doneTotalHours").textContent = `${hrs} ghante ${mins} minute`;
  } else {
    document.getElementById("offDutyPanel").style.display = "block";
  }
}

// ---------------- PUNCH IN ----------------

document.getElementById("punchInBtn").addEventListener("click", async () => {
  const btn = document.getElementById("punchInBtn");
  btn.disabled = true;
  btn.textContent = "Location le rahe hain...";
  try {
    const loc = await getLocation();
    const now = firebase.firestore.FieldValue.serverTimestamp();

    await db.collection("attendance").doc(todayDocId).set({
      employeeId: currentUser.uid,
      employeeName: employeeData.name || currentUser.email,
      date: todayStr(),
      punchInTime: now,
      punchInLat: loc.lat,
      punchInLng: loc.lng,
      punchOutTime: null,
      totalMinutes: 0,
      status: "present",
      outOfZoneEvents: 0
    });

    punchInMs = Date.now();
    document.getElementById("offDutyPanel").style.display = "none";
    document.getElementById("onDutyPanel").style.display = "block";
    document.getElementById("punchInTimeLabel").textContent = new Date().toLocaleTimeString("en-IN");
    startTimer();
    startLocationPings();
    savePing(loc); // first ping right away
  } catch (e) {
    alert("Punch-in nahi ho paya: " + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = "Punch In → Duty Shuru Karein";
  }
});

// ---------------- PUNCH OUT ----------------

document.getElementById("punchOutBtn").addEventListener("click", async () => {
  const btn = document.getElementById("punchOutBtn");
  btn.disabled = true;
  btn.textContent = "Location le rahe hain...";
  try {
    const loc = await getLocation();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const totalMinutes = Math.max(0, Math.round((Date.now() - punchInMs) / 60000));

    await db.collection("attendance").doc(todayDocId).update({
      punchOutTime: now,
      punchOutLat: loc.lat,
      punchOutLng: loc.lng,
      totalMinutes: totalMinutes
    });

    if (pingInterval) clearInterval(pingInterval);
    if (timerInterval) clearInterval(timerInterval);
    await loadTodayStatus();
  } catch (e) {
    alert("Punch-out nahi ho paya: " + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = "Punch Out → Duty Khatam Karein";
  }
});

// ---------------- TIMER ----------------

function startTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const elapsed = Date.now() - punchInMs;
    const h = Math.floor(elapsed / 3600000);
    const m = Math.floor((elapsed % 3600000) / 60000);
    const s = Math.floor((elapsed % 60000) / 1000);
    document.getElementById("timerDisplay").textContent =
      `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }, 1000);
}

// ---------------- LOCATION PINGS + GEOFENCE ----------------

function startLocationPings() {
  if (pingInterval) clearInterval(pingInterval);
  pingInterval = setInterval(async () => {
    try {
      const loc = await getLocation();
      await savePing(loc);
    } catch (e) {
      console.error("Ping fail:", e);
    }
  }, PING_EVERY_MS);
}

async function savePing(loc) {
  let insideGeofence = true;
  let distance = null;

  if (employeeData.geofenceLat && employeeData.geofenceLng && employeeData.geofenceRadius) {
    distance = haversineMeters(loc.lat, loc.lng, employeeData.geofenceLat, employeeData.geofenceLng);
    insideGeofence = distance <= employeeData.geofenceRadius;
  }

  await db.collection("locationPings").add({
    employeeId: currentUser.uid,
    employeeName: employeeData.name || currentUser.email,
    date: todayStr(),
    timestamp: firebase.firestore.FieldValue.serverTimestamp(),
    lat: loc.lat,
    lng: loc.lng,
    insideGeofence: insideGeofence,
    distanceMeters: distance
  });

  const warningEl = document.getElementById("geofenceWarning");

  if (!insideGeofence) {
    warningEl.style.display = "block";
    await db.collection("alerts").add({
      employeeId: currentUser.uid,
      employeeName: employeeData.name || currentUser.email,
      timestamp: firebase.firestore.FieldValue.serverTimestamp(),
      type: "geofence_exit",
      message: `${employeeData.name || currentUser.email} apni assigned area se ${Math.round(distance)} meter door hai`
    });
    await db.collection("attendance").doc(todayDocId).update({
      outOfZoneEvents: firebase.firestore.FieldValue.increment(1)
    });
  } else {
    warningEl.style.display = "none";
  }
}

// ---------------- RECENT HISTORY ----------------

async function loadRecentHistory() {
  const el = document.getElementById("recentHistory");
  const snap = await db.collection("attendance")
    .where("employeeId", "==", currentUser.uid)
    .orderBy("date", "desc")
    .limit(7)
    .get();

  if (snap.empty) {
    el.textContent = "Koi history nahi mili";
    return;
  }

  let html = "";
  snap.forEach((doc) => {
    const d = doc.data();
    const hrs = d.totalMinutes ? (d.totalMinutes / 60).toFixed(1) : "-";
    html += `<div class="emp-row">
      <div><div class="emp-name">${d.date}</div><div class="emp-meta">${d.status}</div></div>
      <div class="emp-meta">${hrs} ghante</div>
    </div>`;
  });
  el.innerHTML = html;
}
