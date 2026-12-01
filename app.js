import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  onSnapshot,
  arrayUnion,
  getDoc
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// 1. Replace with your Firebase project's configuration
 const firebaseConfig = {
    apiKey: "AIzaSyAsKny4Rr--gfdA-vsOBkA1yQKIRqFMlUU",
    authDomain: "family-secret-santa-f05ad.firebaseapp.com",
    projectId: "family-secret-santa-f05ad",
    storageBucket: "family-secret-santa-f05ad.firebasestorage.app",
    messagingSenderId: "255968970966",
    appId: "1:255968970966:web:afd71a38961d7489ad6177",
    measurementId: "G-ZVDLVEV297"
  };

// Initialize Firebase & Firestore
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const roomRef = doc(db, "rooms", "christmas2026");

// DOM Elements
const joinSection = document.getElementById("join-section");
const lobbySection = document.getElementById("lobby-section");
const resultSection = document.getElementById("result-section");

const nameInput = document.getElementById("name-input");
const joinBtn = document.getElementById("join-btn");
const participantsList = document.getElementById("participants-list");
const playerCount = document.getElementById("player-count");
const drawBtn = document.getElementById("draw-btn");
const secretMatchName = document.getElementById("secret-match-name");
const resetBtn = document.getElementById("reset-btn");

// Track the current user locally via localStorage so refreshing keeps them logged in
let currentUserId = localStorage.getItem("secret_santa_uid");

// Ensure the room document exists on first load
async function ensureRoomExists() {
  const roomSnap = await getDoc(roomRef);
  if (!roomSnap.exists()) {
    await setDoc(roomRef, {
      status: "waiting",
      participants: []
    });
  }
}
ensureRoomExists();

// 2. Join Room Handler
joinBtn.addEventListener("click", async () => {
  const name = nameInput.value.trim();
  if (!name) return alert("Please enter your name!");

  joinBtn.disabled = true;
  joinBtn.textContent = "Joining...";

  try {
    currentUserId = "user_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
    localStorage.setItem("secret_santa_uid", currentUserId);

    const newParticipant = {
      id: currentUserId,
      name: name,
      assignedTo: null
    };

    await updateDoc(roomRef, {
      participants: arrayUnion(newParticipant)
    });
  } catch (error) {
    console.error("Error joining room:", error);
    alert("Could not join the room. Check your connection.");
    joinBtn.disabled = false;
    joinBtn.textContent = "Join the Sleigh";
  }
});

// 3. Real-Time Listener (Updates every connected phone simultaneously)
onSnapshot(roomRef, (docSnap) => {
  if (!docSnap.exists()) return;

  const data = docSnap.data();
  const participants = data.participants || [];
  const currentUser = participants.find(p => p.id === currentUserId);

  // If user has not joined yet, keep them on the Join screen
  if (!currentUser) {
    joinSection.classList.remove("hidden");
    lobbySection.classList.add("hidden");
    resultSection.classList.add("hidden");
    return;
  }

  // State A: Waiting in the Lobby
  if (data.status === "waiting") {
    joinSection.classList.add("hidden");
    lobbySection.classList.remove("hidden");
    resultSection.classList.add("hidden");

    // Update player list UI
    playerCount.textContent = participants.length;
    participantsList.innerHTML = participants
      .map(p => `
        <li class="flex items-center justify-between bg-white/10 px-3 py-2 rounded-lg text-sm">
          <span class="font-semibold">${escapeHTML(p.name)}</span>
          ${p.id === currentUserId ? '<span class="text-xs text-amber-300 font-bold">(You)</span>' : ''}
        </li>
      `)
      .join("");

    // Disable draw button if fewer than 2 people are in the room
    drawBtn.disabled = participants.length < 2;
  }

  // State B: Names Have Been Drawn!
  if (data.status === "drawn") {
    joinSection.classList.add("hidden");
    lobbySection.classList.add("hidden");
    resultSection.classList.remove("hidden");

    secretMatchName.textContent = currentUser.assignedTo || "Error finding match";
  }
});

// 4. Draw Button Handler (Circular Shift Derangement)
drawBtn.addEventListener("click", async () => {
  const roomSnap = await getDoc(roomRef);
  if (!roomSnap.exists()) return;

  const participants = roomSnap.data().participants || [];
  if (participants.length < 2) {
    return alert("You need at least 2 family members in the room to draw!");
  }

  // Shuffle copy of participants
  const shuffled = [...participants];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Assign each person to the next person in the shuffled array
  const matchedParticipants = shuffled.map((giver, index) => {
    const receiver = shuffled[(index + 1) % shuffled.length];
    return {
      ...giver,
      assignedTo: receiver.name
    };
  });

  // Save matches and flip room status to "drawn"
  await updateDoc(roomRef, {
    status: "drawn",
    participants: matchedParticipants
  });
});

// 5. Reset Button Handler
resetBtn.addEventListener("click", async () => {
  const confirmed = confirm("Are you sure you want to clear everyone and restart the game?");
  if (!confirmed) return;

  localStorage.removeItem("secret_santa_uid");
  currentUserId = null;

  await setDoc(roomRef, {
    status: "waiting",
    participants: []
  });
});

// Helper to prevent XSS from user-entered names
function escapeHTML(str) {
  return str.replace(/[&<>'"]/g,
    tag => ({
      '&': '&',
      '<': '<',
      '>': '>',
      "'": ''',
      '"': '"'
    }[tag])
  );
}