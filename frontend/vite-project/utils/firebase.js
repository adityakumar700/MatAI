import { initializeApp } from "firebase/app";
import { GoogleAuthProvider } from "firebase/auth";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries
import { getAuth } from "firebase/auth";
// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: "ai-project-ea20b.firebaseapp.com",
  projectId: "ai-project-ea20b",
  storageBucket: "ai-project-ea20b.firebasestorage.app",
  messagingSenderId: "809079322758",
  appId: "1:809079322758:web:8258e7d8b63b7c31943907"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();