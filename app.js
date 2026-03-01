"use strict";



const CTestGenerator = (() => {
    

    function splitSentences(text) {
        const raw = text.trim();
        const parts = [];
        let current = "";
        for (let i = 0; i < raw.length; i++) {
            current += raw[i];
            if (
                (raw[i] === "." || raw[i] === "!" || raw[i] === "?") &&
                (i + 1 >= raw.length || raw[i + 1] === " " || raw[i + 1] === "\n")
            ) {
                parts.push(current.trim());
                current = "";
            }
        }
        if (current.trim()) parts.push(current.trim());
        return parts;
    }


    function tokenise(sentence) {
        
        const regex = /(\S+)/g;
        const tokens = [];
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(sentence)) !== null) {
            if (match.index > lastIndex) {
                tokens.push({ type: "sep", value: sentence.slice(lastIndex, match.index) });
            }
            tokens.push({ type: "word", value: match[0] });
            lastIndex = match.index + match[0].length;
        }
        if (lastIndex < sentence.length) {
            tokens.push({ type: "sep", value: sentence.slice(lastIndex) });
        }
        return tokens;
    }


    function stripPunct(word) {
        const m = word.match(/^([^a-zA-ZäöüÄÖÜß]*)([a-zA-ZäöüÄÖÜß].*[a-zA-ZäöüÄÖÜß]|[a-zA-ZäöüÄÖÜß])([^a-zA-ZäöüÄÖÜß]*)$/);
        if (!m) return null;
        return { prefix: m[1], core: m[2], suffix: m[3] };
    }



    function mutilate(core) {
        const len = core.length;
        if (len < 3) return null;

        let splitAt;
        if (len <= 4) {
            splitAt = len - 1;
        } else {
            splitAt = Math.floor(len / 2);
        }

        const shown = core.slice(0, splitAt);
        const hidden = core.slice(splitAt);
        if (hidden.length < 1) return null;
        return { shown, hidden };
    }


    function generate(text) {
        const sentences = splitSentences(text);
        const segments = [];
        const answers = [];
        let gapIndex = 0;
        let wordCounter = 0;

        for (let si = 0; si < sentences.length; si++) {
            const sentence = sentences[si];

            if (si === 0) {
                
                segments.push({ type: "text", value: sentence + (si < sentences.length - 1 ? " " : "") });
                continue;
            }

            const tokens = tokenise(sentence);

            for (const token of tokens) {
                if (token.type === "sep") {
                    segments.push({ type: "text", value: token.value });
                    continue;
                }

            
                wordCounter++;
                const isTarget = wordCounter % 2 === 0; 

                if (!isTarget) {
                    segments.push({ type: "text", value: token.value });
                    continue;
                }

            
                const parsed = stripPunct(token.value);
                if (!parsed) {
                    segments.push({ type: "text", value: token.value });
                    continue;
                }

                const mut = mutilate(parsed.core);
                if (!mut) {
                
                    segments.push({ type: "text", value: token.value });
                    continue;
                }

        
                answers.push(mut.hidden);
                segments.push({
                    type: "gap",
                    gapIndex,
                    displayPrefix: parsed.prefix + mut.shown,
                    
                    displaySuffix: parsed.suffix,
                    
                    answer: mut.hidden,
                    fullWord: token.value,
                });
                gapIndex++;
            }


            if (si < sentences.length - 1) {
                segments.push({ type: "text", value: " " });
            }
        }

        return { segments, answers };
    }

    return { generate };
})();



const Scorer = (() => {
    function normalize(str) {
        return str.trim().toLowerCase().replace(/ß/g, "ss");
    }



    function check(userAnswers, correctAnswers) {
        const results = correctAnswers.map((correct, i) => {
            const user = userAnswers[i] ?? "";
            const isCorrect = normalize(user) === normalize(correct);
            return { user, correct, isCorrect };
        });
        const score = results.filter((r) => r.isCorrect).length;
        return { results, score, total: correctAnswers.length };
    }

    return { check };
})();


const AnalyticsTracker = (() => {
    const KEY = "ctest_analytics";

    function load() {
        try {
            return JSON.parse(localStorage.getItem(KEY)) || { attempts: [] };
        } catch {
            return { attempts: [] };
        }
    }

    function save(data) {
        localStorage.setItem(KEY, JSON.stringify(data));
    }

    function record(textId, score, total, mistakeWords) {
        const data = load();
        data.attempts.push({
            textId,
            score,
            total,
            percent: Math.round((score / total) * 100),
            mistakeWords,
            date: new Date().toISOString(),
        });
        save(data);
    }

    function getAttempts() {
        return load().attempts;
    }

    return { record, getAttempts };
})();



const App = (() => {
    let currentSegments = [];
    let currentAnswers = [];
    let currentTextId = null;
    let isChecked = false;


    const dom = {};

    function $(id) {
        return document.getElementById(id);
    }


    function renderLibrary(level) {
        const grid = dom.libraryGrid;
        grid.innerHTML = "";
        const texts = TEXT_LIBRARY.filter((t) => t.level === level);
        texts.forEach((t) => {
            const card = document.createElement("div");
            card.className = "text-card";
            card.dataset.id = t.id;
            card.innerHTML = `
        <div class="card-level-badge">${t.level}</div>
        <h3 class="card-title">${t.title}</h3>
        <p class="card-source">${t.source}</p>
        <button class="btn btn-primary card-start-btn" data-id="${t.id}">
          <span>Start C-Test</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>`;
            grid.appendChild(card);
        });
    }


    function renderCTest(textObj) {
        isChecked = false;
        const { segments, answers } = CTestGenerator.generate(textObj.text);
        currentSegments = segments;
        currentAnswers = answers;
        currentTextId = textObj.id;

        dom.testTitle.textContent = textObj.title;
        dom.testLevel.textContent = textObj.level;

        
        const container = dom.testTextContainer;
        container.innerHTML = "";

        segments.forEach((seg) => {
            if (seg.type === "text") {
                container.appendChild(document.createTextNode(seg.value));
            } else {
                
                const wrapper = document.createElement("span");
                wrapper.className = "gap-wrapper";

            
                const shown = document.createElement("span");
                shown.className = "gap-prefix";
                shown.textContent = seg.displayPrefix;

                const input = document.createElement("input");
                input.type = "text";
                input.className = "gap-input";
                input.dataset.gapIndex = seg.gapIndex;
                input.dataset.answer = seg.answer;
                input.setAttribute("autocomplete", "off");
                input.setAttribute("autocorrect", "off");
                input.setAttribute("autocapitalize", "off");
                input.setAttribute("spellcheck", "false");
                input.setAttribute("aria-label", `Gap ${seg.gapIndex + 1}`);
                
                input.style.width = Math.max(2, seg.answer.length + 1) * 0.75 + "em";

                
                const suffix = document.createElement("span");
                suffix.className = "gap-suffix";
                suffix.textContent = seg.displaySuffix;

                input.addEventListener("input", () => {
                    if (!isChecked) updateProgress();
                });

                input.addEventListener("keydown", (e) => {
                    if (e.key === "Enter") focusNextGap(seg.gapIndex);
                });

                wrapper.appendChild(shown);
                wrapper.appendChild(input);
                wrapper.appendChild(suffix);
                container.appendChild(wrapper);
            }
        });

        updateProgress();
        showView("test");
    }

    function focusNextGap(currentIndex) {
        const next = document.querySelector(`.gap-input[data-gap-index="${currentIndex + 1}"]`);
        if (next) next.focus();
    }

    
    function updateProgress() {
        const inputs = document.querySelectorAll(".gap-input");
        const filled = [...inputs].filter((i) => i.value.trim().length > 0).length;
        const total = inputs.length;
        const pct = total === 0 ? 0 : Math.round((filled / total) * 100);
        dom.progressBar.style.width = pct + "%";
        dom.progressLabel.textContent = `${filled} / ${total} gaps filled`;
    }

    
    function checkAnswers() {
        if (isChecked) return;
        isChecked = true;

        const inputs = document.querySelectorAll(".gap-input");
        const userAnswers = [...inputs].map((i) => i.value);
        const { results, score, total } = Scorer.check(userAnswers, currentAnswers);

        
        inputs.forEach((input, i) => {
            const r = results[i];
            input.disabled = true;
            if (r.isCorrect) {
                input.classList.add("gap-correct");
            } else {
                input.classList.add("gap-wrong");
                
                const wrapper = input.closest(".gap-wrapper");
                const hint = document.createElement("span");
                hint.className = "gap-hint";
                hint.textContent = r.correct;
                wrapper.appendChild(hint);
            }
        });

        
        const pct = total > 0 ? Math.round((score / total) * 100) : 0;
        dom.scoreNumber.textContent = score;
        dom.scoreTotal.textContent = total;
        dom.scorePercent.textContent = pct + "%";
        setScoreColour(pct);
        dom.resultsPanel.classList.remove("hidden");
        dom.resultsPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });

        
        const mistakeWords = results
            .filter((r) => !r.isCorrect)
            .map((r) => r.correct);
        AnalyticsTracker.record(currentTextId, score, total, mistakeWords);
    }

    function setScoreColour(pct) {
        const dot = dom.scoreDot;
        dot.className = "score-dot";
        if (pct >= 80) dot.classList.add("score-dot--great");
        else if (pct >= 50) dot.classList.add("score-dot--ok");
        else dot.classList.add("score-dot--poor");
    }

    
    function resetTest() {
        isChecked = false;
        const inputs = document.querySelectorAll(".gap-input");
        inputs.forEach((input) => {
            input.value = "";
            input.disabled = false;
            input.classList.remove("gap-correct", "gap-wrong");
        });
        document.querySelectorAll(".gap-hint").forEach((h) => h.remove());
        dom.resultsPanel.classList.add("hidden");
        updateProgress();
        inputs[0]?.focus();
    }

    
    function generateCustomCTest() {
        const text = dom.customTextarea.value.trim();
        if (text.length < 50) {
            showCustomError("Langer text bitte mehr als 50 wörter).");
            return;
        }
        clearCustomError();
        const pseudoEntry = {
            id: "custom",
            title: "Eigene Text",
            level: "—",
            source: "User input",
            text,
        };
        renderCTest(pseudoEntry);
    }

    function showCustomError(msg) {
        dom.customError.textContent = msg;
        dom.customError.classList.remove("hidden");
    }

    function clearCustomError() {
        dom.customError.classList.add("hidden");
    }


    function showView(view) {
        dom.libraryView.classList.toggle("hidden", view !== "library");
        dom.testView.classList.toggle("hidden", view !== "test");
        dom.customView.classList.toggle("hidden", view !== "custom");

        dom.navLibrary.classList.toggle("nav--active", view === "library");
        dom.navCustom.classList.toggle("nav--active", view === "custom");
    }

    
    function init() {
        
        dom.libraryGrid = $("libraryGrid");
        dom.levelSelect = $("levelSelect");
        dom.libraryView = $("libraryView");
        dom.testView = $("testView");
        dom.customView = $("customView");
        dom.testTitle = $("testTitle");
        dom.testLevel = $("testLevelBadge");
        dom.testTextContainer = $("testTextContainer");
        dom.progressBar = $("progressBar");
        dom.progressLabel = $("progressLabel");
        dom.resultsPanel = $("resultsPanel");
        dom.scoreNumber = $("scoreNumber");
        dom.scoreTotal = $("scoreTotal");
        dom.scorePercent = $("scorePercent");
        dom.scoreDot = $("scoreDot");
        dom.btnSubmit = $("btnSubmit");
        dom.btnReset = $("btnReset");
        dom.btnBack = $("btnBack");
        dom.navLibrary = $("navLibrary");
        dom.navCustom = $("navCustom");
        dom.customTextarea = $("customTextarea");
        dom.btnGenerate = $("btnGenerate");
        dom.customError = $("customError");

        
        dom.levelSelect.addEventListener("change", () => {
            renderLibrary(dom.levelSelect.value);
        });

        
        dom.libraryGrid.addEventListener("click", (e) => {
            const btn = e.target.closest(".card-start-btn");
            if (!btn) return;
            const id = parseInt(btn.dataset.id, 10);
            const textObj = TEXT_LIBRARY.find((t) => t.id === id);
            if (textObj) renderCTest(textObj);
        });

        
        dom.navLibrary.addEventListener("click", () => showView("library"));
        dom.navCustom.addEventListener("click", () => showView("custom"));
        dom.btnBack.addEventListener("click", () => showView("library"));

        
        dom.btnSubmit.addEventListener("click", checkAnswers);
        dom.btnReset.addEventListener("click", resetTest);

        
        dom.btnGenerate.addEventListener("click", generateCustomCTest);

        
        renderLibrary("B1");
        showView("library");
    }

    return { init };
})();

document.addEventListener("DOMContentLoaded", App.init);
