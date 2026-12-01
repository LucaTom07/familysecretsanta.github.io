import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAsKny4Rr--gfdA-vsOBkA1yQKIRqFMlUU",
  authDomain: "family-secret-santa-f05ad.firebaseapp.com",
  projectId: "family-secret-santa-f05ad",
  storageBucket: "family-secret-santa-f05ad.firebasestorage.app",
  messagingSenderId: "255968970966",
  appId: "1:255968970966:web:afd71a38961d7489ad6177",
  measurementId: "G-ZVDLVEV297"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const roomRef = doc(db, "rooms", "christmas2026");

// DOM elements
const joinSection = document.getElementById("join-section");
const lobbySection = document.getElementById("lobby-section");
const resultSection = document.getElementById("result-section");
const subtitle = document.getElementById("subtitle");
const joinLabel = document.getElementById("join-label");
const nameInput = document.getElementById("name-input");
const joinBtn = document.getElementById("join-btn");
const participantsList = document.getElementById("participants-list");
const playerCount = document.getElementById("player-count");
const drawBtn = document.getElementById("draw-btn");
const secretMatchName = document.getElementById("secret-match-name");
const resetBtn = document.getElementById("reset-btn");

// Remember who this phone is, so refreshing/reopening keeps them signed in
let currentUserId = localStorage.getItem("secret_santa_uid");
let drawing = false;

// Reset button shows once the names are drawn, or anywhere when the URL ends in #admin
const isAdmin = () => location.hash === "#admin";
const showReset = (show) => resetBtn.classList.toggle("hidden", !(show || isAdmin()));
showReset(false);

// Same person regardless of capitals, accents, extra spaces or invisible characters
const normalise = (s) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

// ---- Join (or sign back in by name) ----
async function join() {
  const name = nameInput.value.trim().replace(/\s+/g, " ");
  if (!name) return alert("Please enter your name!");

  joinBtn.disabled = true;
  const originalText = joinBtn.textContent;
  joinBtn.textContent = "Joining...";

  try {
    const id = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      const data = snap.exists() ? snap.data() : { status: "waiting", participants: [] };
      const participants = data.participants || [];

      // Same name already in the room -> sign in as them (also works after the draw)
      const existing = participants.find((p) => normalise(p.name) === normalise(name));
      if (existing) return existing.id;

      if (data.status === "drawn") {
        throw new Error("The draw has already happened and that name isn't on the list.");
      }

      const newId = "user_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
      const updated = [...participants, { id: newId, name, assignedTo: null }];
      if (snap.exists()) tx.update(roomRef, { participants: updated });
      else tx.set(roomRef, { status: "waiting", participants: updated });
      return newId;
    });

    currentUserId = id;
    localStorage.setItem("secret_santa_uid", id);
    // The snapshot listener below switches the screen automatically
  } catch (error) {
    console.error("Error joining room:", error);
    alert(error.message && !error.code ? error.message : "Could not join the room. Check your connection and try again.");
  } finally {
    joinBtn.disabled = false;
    joinBtn.textContent = originalText;
  }
}
joinBtn.addEventListener("click", join);
nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });

// ---- Real-time listener: every phone updates at once ----
onSnapshot(
  roomRef,
  (docSnap) => {
    if (!docSnap.exists()) {
      // First ever visit: create the room
      setDoc(roomRef, { status: "waiting", participants: [] }, { merge: true }).catch(console.error);
      return;
    }

    const data = docSnap.data();
    const participants = data.participants || [];
    const drawn = data.status === "drawn";
    const currentUser = participants.find((p) => p.id === currentUserId);

    // Not signed in (new device, cleared storage, or hasn't joined)
    if (!currentUser) {
      showReset(false);
      joinSection.classList.remove("hidden");
      lobbySection.classList.add("hidden");
      resultSection.classList.add("hidden");
      joinLabel.textContent = drawn ? "Enter your name to see who you're buying for" : "Enter Your Name";
      joinBtn.textContent = drawn ? "Show my match" : "Join the Sleigh";
      subtitle.textContent = drawn ? "The names have been drawn!" : "Join the room & wait for the magic draw!";
      return;
    }

    joinSection.classList.add("hidden");
    showReset(drawn);

    if (!drawn) {
      // Lobby
      lobbySection.classList.remove("hidden");
      resultSection.classList.add("hidden");
      subtitle.textContent = "Waiting for everyone to arrive...";

      playerCount.textContent = participants.length;
      participantsList.innerHTML = participants
        .map((p) => `
          <li class="flex items-center justify-between bg-white/10 px-3 py-2 rounded-lg text-sm">
            <span class="font-semibold">${escapeHTML(p.name)}</span>
            ${p.id === currentUserId ? '<span class="text-xs text-amber-300 font-bold">(You)</span>' : ""}
          </li>`)
        .join("");

      drawBtn.disabled = drawing || participants.length < 2;
    } else {
      // Drawn: only ever show this person's own match
      lobbySection.classList.add("hidden");
      resultSection.classList.remove("hidden");
      subtitle.textContent = "The names have been drawn!";
      secretMatchName.textContent = currentUser.assignedTo || "Error finding match";
    }
  },
  (error) => {
    console.error("Firestore listener error:", error);
    alert("Lost connection to the database. Check your Firestore rules and internet, then refresh.");
  }
);

// ---- Draw: one press assigns everyone, locked for all afterwards ----
drawBtn.addEventListener("click", async () => {
  if (!confirm("Draw names for everyone now? This can't be undone and nobody else can draw afterwards.")) return;

  drawing = true;
  drawBtn.disabled = true;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status === "drawn") return; // someone else already drew

      const participants = data.participants || [];
      if (participants.length < 2) throw new Error("You need at least 2 people to draw!");

      // Fisher-Yates shuffle
      const shuffled = [...participants];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      // Each person gives to the next in the circle -> nobody gets themselves
      const matchById = {};
      shuffled.forEach((giver, i) => {
        matchById[giver.id] = shuffled[(i + 1) % shuffled.length].name;
      });

      tx.update(roomRef, {
        status: "drawn",
        participants: participants.map((p) => ({ ...p, assignedTo: matchById[p.id] }))
      });
    });
  } catch (error) {
    console.error("Draw failed:", error);
    alert(error.message && !error.code ? error.message : "The draw failed. Please try again.");
  } finally {
    drawing = false;
  }
});

// ---- Start a new game ----
resetBtn.addEventListener("click", async () => {
  const answer = prompt(
    "This wipes ALL names and matches for everyone and starts a new game.\n\nType RESET to confirm:"
  );
  if (!answer || answer.trim().toUpperCase() !== "RESET") return;
  try {
    await setDoc(roomRef, { status: "waiting", participants: [] });
    localStorage.removeItem("secret_santa_uid");
    currentUserId = null;
  } catch (error) {
    console.error("Reset failed:", error);
    alert("Could not reset the game. Check your connection and try again.");
  }
});

function escapeHTML(str) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" };
  return String(str).replace(/[&<>'"]/g, (c) => map[c]);
}
