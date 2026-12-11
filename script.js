// Mobile navbar burger toggle
const burger = document.querySelector(".navbar-burger");
const navMenu = document.getElementById(burger.dataset.target);
burger.addEventListener("click", () => {
    const expanded = burger.getAttribute("aria-expanded") === "true";
    burger.setAttribute("aria-expanded", String(!expanded));
    burger.classList.toggle("is-active");
    navMenu.classList.toggle("is-active");
});

// Subtle navbar shadow on scroll
const mainNav = document.getElementById("mainNav");
window.addEventListener( "scroll", () => {
    mainNav.classList.toggle("is-scrolled", window.scrollY > 12);
}, { passive: true });

// Interactive Showcase Tabs in Hero Card
const tabItems = document.querySelectorAll(".tabs li[data-preview]");
const previewPanels = document.querySelectorAll("#previewPanels .preview-panel");

tabItems.forEach((tab) => {
    tab.addEventListener("click", () => {
        const target = tab.dataset.preview;
        tabItems.forEach((t) => {
            const isMatch = t === tab;
            t.classList.toggle("is-active", isMatch);
            t.querySelector("a").setAttribute("aria-selected", String(isMatch));
        });
        previewPanels.forEach((panel) => {
            panel.classList.toggle("is-hidden", panel.dataset.panel !== target);
        });
    });
});

// Scroll-triggered reveal animations
const revealEls = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
        (entries, obs) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-visible");
                    obs.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
} else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
}

// Join Room Modal (redirects to https://drop.idkey.in/?room=CODE)
const joinModal = document.getElementById("joinRoomModal");
const modalCodeInput = document.getElementById("modalRoomCode");
const modalSubmitBtn = document.getElementById("modalSubmitBtn");

function sanitizeCode(val) {
    return (val || "").toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 5);
}

function openJoinModal() {
    joinModal.classList.add("is-active");
    setTimeout(() => modalCodeInput.focus(), 60);
}

function closeJoinModal() {
    joinModal.classList.remove("is-active");
}

document.querySelectorAll(".open-join-modal").forEach((btn) => {
    btn.addEventListener("click", openJoinModal);
});

document.getElementById("closeModalBg").addEventListener("click", closeJoinModal);
document.getElementById("closeModalBtn").addEventListener("click", closeJoinModal);
document.getElementById("cancelModalBtn").addEventListener("click", closeJoinModal);
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && joinModal.classList.contains("is-active")) {
        closeJoinModal();
    }
});

modalCodeInput.addEventListener("input", () => {
    modalCodeInput.value = sanitizeCode(modalCodeInput.value);
    modalSubmitBtn.disabled = modalCodeInput.value.length !== 5;
});

document.getElementById("joinRoomForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = sanitizeCode(modalCodeInput.value);
    if (code.length === 5) {
        window.location.href = `https://drop.idkey.in/a/?room=${encodeURIComponent(code)}`;
    }
});

let us = new URLSearchParams( location.search );
if ( us.has( "room" ) ) {
    window.location.href = `https://drop.idkey.in/a/?room=${us.toString()}`;
}

function getRandomCode( len = 5 ) {
    const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = CHARS.split("").sort((a, b) => Math.random()>0.5?1:-1).join("").slice(0, 5);
    return code;
}

const exampleCodeEL = document.getElementById("example-code");

function changeTextWithFade(element, newText) {
  exampleCodeEL.classList.add("c-is-hidden");
  element.addEventListener( "transitionend", () => {
      element.textContent = newText;
      element.classList.remove("c-is-hidden");
    }, { once: true });
}

setInterval( () => changeTextWithFade(exampleCodeEL, getRandomCode(5)), 2000);