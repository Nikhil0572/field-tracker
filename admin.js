// ============================================================
// ADMIN DASHBOARD LOGIC
// ============================================================

let currentUser = null;
let map = null;
let mapMarkers = {};
let geofenceCircles = {};
let geoPickerMap = null;
let geoPickerMarker = null;
let allEmployeesCache = [];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

document.getElementById("logoutBtn").addEventListener("click", () => auth.signOut());

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    document.getElementById("loginView").style.display = "block";
    document.getElementById("appView").style.display = "none";
    document.getElementById("logoutBtn").style.display = "none";
    return;
  }

  const empDoc = await db.collection("employees").doc(user.uid).get();
  if (!empDoc.exists || !empDoc.data().isAdmin) {
    document.getElementById("loginError").textContent =
      "Ye account admin nahi hai. Apna admin employee document Firestore me isAdmin:true rakhein.";
    auth.signOut();
    return;
  }

  currentUser = user;
  document.getElementById("loginView").style.display = "none";
  document.getElementById("appView").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-flex";
  document.getElementById("userLabel").textContent = empDoc.data().name || user.email;

  initTabs();
  await loadEmployeesList();
  initMap();
  await refreshLiveMap();
  await loadAlerts();
  initGeoPicker();

  document.getElementById("attFrom").value = todayStr();
  document.getElementById("attTo").value = todayStr();
  document.getElementById("salFrom").value = todayStr().slice(0, 8) + "01"; // 1st of month
  document.getElementById("salTo").value = todayStr();
});

// ---------------- TABS ----------------

function initTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((c) => (c.style.display = "none"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).style.display = "block";
      if (btn.dataset.tab === "mapTab" && map) setTimeout(() => map.invalidateSize(), 100);
      if (btn.dataset.tab === "employeesTab" && geoPickerMap) setTimeout(() => geoPickerMap.invalidateSize(), 100);
    });
  });
}

// ---------------- LIVE MAP ----------------

function initMap() {
  map = L.map("map").setView([28.6139, 77.209], 12); // default India center, will re-fit below
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(map);
}

document.getElementById("refreshMapBtn").addEventListener("click", refreshLiveMap);

async function refreshLiveMap() {
  const listEl = document.getElementById("liveEmployeeList");
  const employees = allEmployeesCache;

  let html = "";
  const bounds = [];

  for (const emp of employees) {
    // latest ping today for this employee
    const pingSnap = await db.collection("locationPings")
      .where("employeeId", "==", emp.id)
      .where("date", "==", todayStr())
      .orderBy("timestamp", "desc")
      .limit(1)
      .get();

    // today's attendance
    const attDoc = await db.collection("attendance").doc(`${emp.id}_${todayStr()}`).get();
    const attData = attDoc.exists ? attDoc.data() : null;
    const onDuty = attData && attData.punchInTime && !attData.punchOutTime;

    let statusDot = "dot-gray";
    let statusText = "Absent / Duty shuru nahi hui";
    if (attData && attData.punchOutTime) {
      statusDot = "dot-gray";
      statusText = `Duty complete (${(attData.totalMinutes / 60).toFixed(1)} ghante)`;
    } else if (onDuty) {
      statusDot = "dot-green";
      statusText = "On Duty";
    }

    if (!pingSnap.empty) {
      const ping = pingSnap.docs[0].data();
      const lat = ping.lat, lng = ping.lng;
      bounds.push([lat, lng]);

      if (!ping.insideGeofence) {
        statusDot = "dot-red";
        statusText = `On Duty — ⚠ Zone se bahar (${Math.round(ping.distanceMeters || 0)}m)`;
      }

      const marker = mapMarkers[emp.id] || L.marker([lat, lng]).addTo(map);
      marker.setLatLng([lat, lng]);
      marker.bindPopup(`<strong>${emp.name}</strong><br>${statusText}<br><small>Last update: ${ping.timestamp ? new Date(ping.timestamp.toMillis()).toLocaleTimeString("en-IN") : ""}</small>`);
      mapMarkers[emp.id] = marker;

      // geofence circle
      if (emp.geofenceLat && emp.geofenceLng && emp.geofenceRadius) {
        if (geofenceCircles[emp.id]) map.removeLayer(geofenceCircles[emp.id]);
        geofenceCircles[emp.id] = L.circle([emp.geofenceLat, emp.geofenceLng], {
          radius: emp.geofenceRadius,
          color: "#16897f",
          fillOpacity: 0.05
        }).addTo(map);
      }
    }

    html += `<div class="emp-row">
      <div><span class="dot ${statusDot}"></span><span class="emp-name">${emp.name}</span></div>
      <div class="emp-meta">${statusText}</div>
    </div>`;
  }

  listEl.innerHTML = html || "Koi employee nahi mila. Employees tab me add karein.";
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40] });
}

// ---------------- ALERTS ----------------

async function loadAlerts() {
  const el = document.getElementById("alertsList");
  const snap = await db.collection("alerts").orderBy("timestamp", "desc").limit(20).get();
  if (snap.empty) {
    el.textContent = "Koi alert nahi hai";
    return;
  }
  let html = "";
  snap.forEach((doc) => {
    const d = doc.data();
    const time = d.timestamp ? new Date(d.timestamp.toMillis()).toLocaleString("en-IN") : "";
    html += `<div class="emp-row"><div class="emp-name">${d.message}</div><div class="emp-meta">${time}</div></div>`;
  });
  el.innerHTML = html;
}

// ---------------- ATTENDANCE REPORT ----------------

document.getElementById("loadAttendanceBtn").addEventListener("click", loadAttendanceReport);

async function loadAttendanceReport() {
  const from = document.getElementById("attFrom").value;
  const to = document.getElementById("attTo").value;
  const empFilter = document.getElementById("attEmployeeFilter").value;
  const tbody = document.querySelector("#attendanceTable tbody");
  tbody.innerHTML = `<tr><td colspan="7" class="loader">Loading...</td></tr>`;

  let query = db.collection("attendance").where("date", ">=", from).where("date", "<=", to);
  if (empFilter) query = query.where("employeeId", "==", empFilter);

  const snap = await query.orderBy("date", "desc").get();
  if (snap.empty) {
    tbody.innerHTML = `<tr><td colspan="7">Is date range me koi record nahi mila</td></tr>`;
    return;
  }

  let html = "";
  snap.forEach((doc) => {
    const d = doc.data();
    const inTime = d.punchInTime ? new Date(d.punchInTime.toMillis()).toLocaleTimeString("en-IN") : "-";
    const outTime = d.punchOutTime ? new Date(d.punchOutTime.toMillis()).toLocaleTimeString("en-IN") : "-";
    const hrs = d.totalMinutes ? (d.totalMinutes / 60).toFixed(1) : "0";
    html += `<tr>
      <td>${d.employeeName}</td>
      <td>${d.date}</td>
      <td>${inTime}</td>
      <td>${outTime}</td>
      <td>${hrs}</td>
      <td>${d.status}</td>
      <td>${d.outOfZoneEvents || 0}</td>
    </tr>`;
  });
  tbody.innerHTML = html;
}

// ---------------- SALARY CALCULATION ----------------

document.getElementById("calcSalaryBtn").addEventListener("click", calculateSalary);

let lastSalaryResult = [];

async function calculateSalary() {
  const from = document.getElementById("salFrom").value;
  const to = document.getElementById("salTo").value;
  const tbody = document.querySelector("#salaryTable tbody");
  tbody.innerHTML = `<tr><td colspan="6" class="loader">Calculate ho raha hai...</td></tr>`;

  const totalDaysInRange = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;

  const results = [];
  for (const emp of allEmployeesCache) {
    const snap = await db.collection("attendance")
      .where("employeeId", "==", emp.id)
      .where("date", ">=", from)
      .where("date", "<=", to)
      .get();

    let presentDays = 0;
    let totalMinutes = 0;
    snap.forEach((doc) => {
      const d = doc.data();
      if (d.punchInTime) {
        presentDays += 1;
        totalMinutes += d.totalMinutes || 0;
      }
    });

    const absentDays = Math.max(0, totalDaysInRange - presentDays);
    const dailyRate = emp.dailyRate || 0;
    const salary = dailyRate * presentDays;

    results.push({
      name: emp.name,
      presentDays,
      absentDays,
      totalHours: (totalMinutes / 60).toFixed(1),
      dailyRate,
      salary
    });
  }

  lastSalaryResult = results;

  let html = "";
  results.forEach((r) => {
    html += `<tr>
      <td>${r.name}</td>
      <td>${r.presentDays}</td>
      <td>${r.absentDays}</td>
      <td>${r.totalHours}</td>
      <td>₹${r.dailyRate}</td>
      <td><strong>₹${r.salary}</strong></td>
    </tr>`;
  });
  tbody.innerHTML = html || `<tr><td colspan="6">Koi employee nahi mila</td></tr>`;
}

document.getElementById("exportCsvBtn").addEventListener("click", () => {
  if (!lastSalaryResult.length) {
    alert("Pehle salary calculate karein");
    return;
  }
  let csv = "Employee,Present Days,Absent Days,Total Hours,Daily Rate,Salary\n";
  lastSalaryResult.forEach((r) => {
    csv += `${r.name},${r.presentDays},${r.absentDays},${r.totalHours},${r.dailyRate},${r.salary}\n`;
  });
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `salary_report_${todayStr()}.csv`;
  a.click();
});

// ---------------- EMPLOYEES CRUD ----------------

async function loadEmployeesList() {
  const listEl = document.getElementById("employeeList");
  const filterEl = document.getElementById("attEmployeeFilter");
  const snap = await db.collection("employees").get();

  allEmployeesCache = [];
  let listHtml = "";
  let filterHtml = `<option value="">Sabhi Employees</option>`;

  snap.forEach((doc) => {
    const d = doc.data();
    if (d.isAdmin) return; // don't list admin as field employee
    allEmployeesCache.push({ id: doc.id, ...d });
    listHtml += `<div class="emp-row">
      <div><div class="emp-name">${d.name}</div><div class="emp-meta">${d.phone || ""} · ₹${d.dailyRate || 0}/day</div></div>
      <div class="emp-meta">UID: ${doc.id.slice(0, 8)}...</div>
    </div>`;
    filterHtml += `<option value="${doc.id}">${d.name}</option>`;
  });

  listEl.innerHTML = listHtml || "Abhi koi employee add nahi hua";
  filterEl.innerHTML = filterHtml;
}

document.getElementById("saveEmployeeBtn").addEventListener("click", async () => {
  const uid = document.getElementById("empUid").value.trim();
  const name = document.getElementById("empName").value.trim();
  const phone = document.getElementById("empPhone").value.trim();
  const dailyRate = parseFloat(document.getElementById("empDailyRate").value) || 0;
  const lat = parseFloat(document.getElementById("empLat").value);
  const lng = parseFloat(document.getElementById("empLng").value);
  const radius = parseFloat(document.getElementById("empRadius").value) || 500;

  if (!uid || !name) {
    alert("UID aur Naam dono zaroori hain");
    return;
  }

  await db.collection("employees").doc(uid).set({
    name,
    phone,
    dailyRate,
    isAdmin: false,
    geofenceLat: isNaN(lat) ? null : lat,
    geofenceLng: isNaN(lng) ? null : lng,
    geofenceRadius: radius
  }, { merge: true });

  alert("Employee save ho gaya");
  await loadEmployeesList();
});

// ---------------- GEOFENCE PICKER MAP ----------------

function initGeoPicker() {
  geoPickerMap = L.map("geoPickerMap").setView([28.6139, 77.209], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(geoPickerMap);

  geoPickerMap.on("click", (e) => {
    const { lat, lng } = e.latlng;
    document.getElementById("empLat").value = lat.toFixed(6);
    document.getElementById("empLng").value = lng.toFixed(6);
    if (geoPickerMarker) geoPickerMap.removeLayer(geoPickerMarker);
    geoPickerMarker = L.marker([lat, lng]).addTo(geoPickerMap);
  });
}
