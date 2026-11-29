import RewardRules from '../components/RewardRules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useStore } from '../store';

const lines = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

const text = {
  pl: {
    precision: 'Strefa precyzji',
    precisionText: 'Zatrzymaj szybszy wskaźnik w bardzo wąskiej strefie. Jej pozycja i tempo zmieniają się przy każdym starcie.',
    start: 'Uruchom', stop: 'Zatrzymaj', miss: 'Prawie — wskaźnik zatrzymał się poza polem. Spróbuj ponownie.',
    hit: 'Wskaźnik w strefie. Potwierdzamy wynik…', quiz: 'Tech quiz',
    quizText: 'Osiem praktycznych pytań o wybór i konfigurację sprzętu. Do nagrody potrzebujesz co najmniej 7 poprawnych odpowiedzi.',
    question: 'Pytanie', of: 'z', score: 'Twój wynik', required: 'Do nagrody potrzeba 7/8.',
    ttt: 'Kółko i krzyżyk', tttText: 'Pokonaj sprytnego, ale omylnego bota. Zaczynasz jako X.',
    difficulty: 'Poziom: trudny', yourTurn: 'Twój ruch', botTurn: 'Bot myśli…', reset: 'Nowa plansza',
    won: 'Wygrana! Oto Twoja nagroda', lost: 'Bot wygrał. Możesz od razu zagrać ponownie.',
    draw: 'Remis. Spróbuj jeszcze raz.', copied: 'Kod skopiowany',
    used: 'Dzisiejsza nagroda z tej gry została już odebrana.', copyHint: 'kliknij kod, aby skopiować',
    precisionExpired: 'Sesja wygasła. Uruchom grę ponownie.', timingError: 'Nie udało się potwierdzić czasu. Sprawdź połączenie i spróbuj ponownie.', checking: 'Sprawdzam wynik…',
    review: 'Sprawdź odpowiedzi', yourAnswer: 'Twoja odpowiedź', correctAnswer: 'Poprawna odpowiedź', quizUsed: 'Dzisiejsza próba została już zakończona.', tomorrow: 'Kolejna próba jutro.',
    loading: 'Ładuję pytania…', retry: 'Spróbuj ponownie',
    chooseMarket: 'Wybierz region i spróbuj ponownie.',
    quizResume: 'Wczytaj aktualne pytanie i spróbuj ponownie.',
    boardExpired: 'Sesja wygasła lub jest niedostępna. Zacznij od nowej planszy.',
    boardResume: 'Plansza się zmieniła. Wybierz wolne pole lub zacznij nową grę.',
    boardFinished: 'Koniec gry',
    cell: 'Pole', emptyCell: 'puste', copyFailed: 'Nie udało się skopiować kodu. Możesz zaznaczyć go i skopiować ręcznie.',
    freeShipping: 'Darmowa dostawa', newDiscount: 'na nowy sprzęt ze sklepu', usedGift: 'prezent do używanego sprzętu',
    gifts: { care_kit: 'zestaw do czyszczenia', eco_pack: 'opakowanie ochronne', usb_c_cable: 'kabel USB‑C', device_inspection: 'bezpłatna kontrola urządzenia' },
  },
  uk: {
    precision: 'Зона точності', precisionText: 'Зупини швидший вказівник у дуже вузькій зоні. Її позиція та швидкість змінюються під час кожного запуску.',
    start: 'Запустити', stop: 'Зупинити', miss: 'Майже — вказівник зупинився поза полем. Спробуй ще раз.',
    hit: 'Вказівник у зоні. Сервер підтверджує результат…', quiz: 'Техноквіз',
    quizText: 'Вісім ситуацій про вибір і налаштування техніки. Для нагороди потрібно щонайменше 7 правильних відповідей.',
    question: 'Питання', of: 'з', score: 'Твій результат', required: 'Для нагороди потрібно 7/8.',
    ttt: 'Хрестики-нулики', tttText: 'Переможи розумного, але не безпомилкового бота. Ти граєш за X.',
    difficulty: 'Рівень: складний', yourTurn: 'Твій хід', botTurn: 'Бот думає…', reset: 'Нова гра',
    won: 'Перемога! Ось твоя нагорода', lost: 'Бот переміг. Можна одразу зіграти ще раз.',
    draw: 'Нічия. Спробуй ще раз.', copied: 'Код скопійовано',
    used: 'Сьогоднішню нагороду з цієї гри вже отримано.', copyHint: 'натисни код, щоб скопіювати',
    precisionExpired: 'Сесія завершилася. Запусти гру знову.', timingError: 'Не вдалося підтвердити час. Перевір з’єднання й спробуй знову.', checking: 'Перевіряю результат…',
    review: 'Переглянути відповіді', yourAnswer: 'Твоя відповідь', correctAnswer: 'Правильна відповідь', quizUsed: 'Сьогоднішню спробу вже завершено.', tomorrow: 'Наступна спроба завтра.',
    loading: 'Завантажую запитання…', retry: 'Спробувати знову',
    chooseMarket: 'Вибери регіон і спробуй знову.',
    quizResume: 'Завантаж поточне запитання й спробуй знову.',
    boardExpired: 'Сесія завершилася або недоступна. Почни нову гру.',
    boardResume: 'Поле змінилося. Обери вільну клітинку або почни нову гру.',
    boardFinished: 'Гру завершено',
    cell: 'Клітинка', emptyCell: 'порожня', copyFailed: 'Не вдалося скопіювати код. Його можна виділити й скопіювати вручну.',
    freeShipping: 'Безкоштовна доставка', newDiscount: 'на нову техніку від магазину', usedGift: 'подарунок до вживаної техніки',
    gifts: { care_kit: 'набір для чищення', eco_pack: 'захисне пакування', usb_c_cable: 'кабель USB‑C', device_inspection: 'безкоштовна перевірка пристрою' },
  },
  en: {
    precision: 'Precision zone', precisionText: 'Stop the faster pointer inside a very narrow zone. Its position and speed change on every start.',
    start: 'Start', stop: 'Stop', miss: 'Close — the pointer stopped outside the field. Try again.',
    hit: 'Pointer in the zone. Confirming the result…', quiz: 'Tech quiz',
    quizText: 'Eight practical questions about choosing and configuring hardware. You need at least 7 correct answers.',
    question: 'Question', of: 'of', score: 'Your score', required: 'You need 7/8 for a reward.',
    ttt: 'Tic-tac-toe', tttText: 'Beat a smart but fallible bot. You play as X.',
    difficulty: 'Level: hard', yourTurn: 'Your turn', botTurn: 'Bot is thinking…', reset: 'New board',
    won: 'You won! Here is your reward', lost: 'The bot won. You can retry now.', draw: 'Draw. Try again.',
    copied: 'Code copied', used: 'Today’s reward from this game has already been claimed.', copyHint: 'click the code to copy',
    precisionExpired: 'This session expired. Start the game again.', timingError: 'Could not confirm timing. Check your connection and try again.', checking: 'Checking the result…',
    review: 'Review your answers', yourAnswer: 'Your answer', correctAnswer: 'Correct answer', quizUsed: 'Today’s attempt has already been completed.', tomorrow: 'Next attempt tomorrow.',
    loading: 'Loading questions…', retry: 'Try again',
    chooseMarket: 'Choose a region and try again.',
    quizResume: 'Reload the current question and try again.',
    boardExpired: 'This session expired or is unavailable. Start a new board.',
    boardResume: 'The board changed. Choose an empty cell or start a new board.',
    boardFinished: 'Game over',
    cell: 'Cell', emptyCell: 'empty', copyFailed: 'Could not copy the code. You can select and copy it manually.',
    freeShipping: 'Free delivery', newDiscount: 'on new store items', usedGift: 'gift with a pre-owned item',
    gifts: { care_kit: 'care kit', eco_pack: 'protective packaging', usb_c_cable: 'USB‑C cable', device_inspection: 'free device inspection' },
  },
};

const gameErrorKeys = {
  INVALID_REGION: 'chooseMarket',
  QUIZ_NOT_FOUND: 'quizResume',
  QUIZ_EXPIRED: 'quizResume',
  STALE_QUIZ_ANSWER: 'quizResume',
  INVALID_QUIZ_ANSWER: 'quizResume',
  DAILY_ATTEMPT_USED: 'quizUsed',
  GAME_NOT_FOUND: 'boardExpired',
  GAME_EXPIRED: 'boardExpired',
  GAME_FINISHED: 'boardFinished',
  STALE_GAME_MOVE: 'boardResume',
  INVALID_GAME_MOVE: 'boardResume',
  CELL_OCCUPIED: 'boardResume',
  INVALID_GAME_TIME: 'timingError',
};

function gameStatus(notice, copy, game) {
  if (typeof notice === 'string') return copy[notice] || notice;
  const key = game === 'precision' && ['GAME_NOT_FOUND', 'GAME_EXPIRED', 'GAME_FINISHED'].includes(notice.code)
    ? 'precisionExpired'
    : gameErrorKeys[notice.code];
  return copy[key] || notice.message;
}

function resultFor(board) {
  const line = lines.find((candidate) => board[candidate[0]] && candidate.every((index) => board[index] === board[candidate[0]]));
  if (line) return { winner: board[line[0]], line };
  return board.every(Boolean) ? { winner: 'draw', line: [] } : { winner: null, line: [] };
}

function Reward({ result, c }) {
  const { formatPrice, language, flash } = useStore();
  if (!result?.rewardCode) return null;
  const gift = c.gifts[result.giftKey] || c.usedGift;
  const shippingTitle = { uk: 'Знижка на доставку', pl: 'Rabat na dostawę', en: 'Shipping discount' }[language];
  const title = result.rewardType === 'shipping' ? shippingTitle : `${result.percent}% ${c.newDiscount}`;
  const alternative = result.rewardType === 'smart' ? `${gift} — ${c.usedGift}` : null;
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(result.rewardCode);
      flash(c.copied);
    } catch {
      flash(c.copyFailed);
    }
  };
  return (
    <button className="reward-code" type="button" onClick={copyCode}>
      <span>{result.rewardType === 'shipping' ? formatPrice((result.maxDiscountCents || 0) / 100, result.currency) : `${result.percent}%`}</span>
      <b>{title}</b>
      {alternative && <small>{alternative}</small>}
      {result.maxDiscountCents != null && <small>{language === 'uk' ? 'Максимум' : language === 'en' ? 'Maximum' : 'Maksymalnie'}: {formatPrice(result.maxDiscountCents / 100, result.currency)}</small>}
      <small>{language === 'uk' ? '7 днів · один раз · нова техніка магазину' : language === 'en' ? '7 days · single use · new store devices' : '7 dni · jeden raz · nowy sprzęt sklepu'}</small>
      <code>{result.rewardCode}</code>
      <small>{c.copyHint}</small>
    </button>
  );
}

function GamesContent({ game }) {
  const { t, user, language, region } = useStore();
  const c = text[language] || text.pl;
  const precisionMarker = useRef(null);
  const precisionPosition = useRef(0);
  const precisionFrame = useRef(0);
  const moveMarker = useCallback((position) => {
    precisionPosition.current = position;
    if (precisionMarker.current) precisionMarker.current.style.left = `${position}%`;
  }, []);
  const precisionElapsedRef = useRef(0);
  const precisionLifetimeRef = useRef(30000);
  const precisionGate = useRef(false);
  const [precisionBusy, setPrecisionBusy] = useState(false);
  const [precisionSession, setPrecisionSession] = useState('');
  const startRef = useRef(0);
  const precisionCycleRef = useRef(1250);
  const [precisionTarget, setPrecisionTarget] = useState(50);
  const [running, setRunning] = useState(false);
  const [precisionMessage, setPrecisionMessage] = useState('');
  const [spinReward, setSpinReward] = useState(null);
  const [challenge, setChallenge] = useState(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizResult, setQuizResult] = useState(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizLoading, setQuizLoading] = useState(game === 'quiz');
  const [quizError, setQuizError] = useState('');
  const [quizReload, setQuizReload] = useState(0);
  const quizAnswerGate = useRef(false);
  const [board, setBoard] = useState(Array(9).fill(null));
  const [gameMessage, setGameMessage] = useState('');
  const [tttReward, setTttReward] = useState(null);
  const [tttBusy, setTttBusy] = useState(false);
  const [tttLoading, setTttLoading] = useState(game === 'tictactoe');
  const [tttSession, setTttSession] = useState(null);
  const tttGate = useRef(false);
  const receiveGame = useCallback((data) => {
    setBoard(data.board); setTttSession({ id: data.sessionId, revision: data.revision });
    setTttReward(data.reward);
    setGameMessage(data.reward?.used ? 'used' : data.winner === 'X' ? 'won' : data.winner === 'O' ? 'lost' : data.winner === 'draw' ? 'draw' : '');
  }, []);

  useEffect(() => {
    if (!user || game !== 'tictactoe') return;
    let active = true;
    api('/rewards/tictactoe/current').then((data) => {
      if (!active) return;
      if (data.region === region) receiveGame(data);
      else { setBoard(Array(9).fill(null)); setTttSession(null); setTttReward(null); setGameMessage(''); }
    }).catch((error) => { if (active && ![404, 410].includes(error.status)) setGameMessage(error); }).finally(() => { if (active) setTttLoading(false); });
    return () => { active = false; };
  }, [user, game, region, receiveGame]);

  const receiveQuiz = useCallback((data) => {
    setChallenge(data); setQuizIndex(data.revision || 0); setQuizError('');
    setQuizResult(data.result || (data.attempted ? { won: false, used: true, correct: 0, total: data.total } : null));
  }, []);

  useEffect(() => {
    if (!user || game !== 'quiz') return;
    let active = true;
    api(`/rewards/quiz?language=${language}&region=${region}`).then((data) => {
      if (!active) return;
      receiveQuiz(data);
    }).catch((error) => { if (active) setQuizError(error); }).finally(() => { if (active) setQuizLoading(false); });
    return () => { active = false; };
  }, [game, language, user, quizReload, region, receiveQuiz]);

  useEffect(() => { quizAnswerGate.current = false; }, [quizIndex, challenge]);

  useEffect(() => {
    if (!running) return undefined;
    const animate = (time) => {
      const elapsed = Math.max(0, time - startRef.current);
      if (elapsed >= precisionLifetimeRef.current) { setRunning(false); setPrecisionMessage('precisionExpired'); return; }
      const phase = (elapsed % precisionCycleRef.current) / precisionCycleRef.current;
      const next = phase < 0.5 ? phase * 200 : (1 - phase) * 200;
      precisionElapsedRef.current = elapsed;
      moveMarker(next);
      precisionFrame.current = requestAnimationFrame(animate);
    };
    precisionFrame.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(precisionFrame.current);
  }, [running, moveMarker]);

  const gameState = useMemo(() => resultFor(board), [board]);
  const botTurn = tttBusy || tttLoading;

  const acceptPrecision = (data) => {
    const result = data.result;
    setSpinReward(result); moveMarker(result.position);
    setPrecisionMessage(result.used ? 'used' : result.won ? 'won' : 'miss');
  };
  const startPrecision = async () => {
    if (precisionGate.current) return;
    precisionGate.current = true; setPrecisionBusy(true); setPrecisionMessage(''); setSpinReward(null);
    try {
      const data = await api('/rewards/precision/start', { method: 'POST', body: JSON.stringify({ region }) });
      setPrecisionSession(data.sessionId); setPrecisionTarget(data.target); precisionCycleRef.current = data.cycleMs;
      precisionLifetimeRef.current = Math.max(0, data.expiresAt - data.serverTime);
      startRef.current = performance.now(); precisionElapsedRef.current = 0; moveMarker(0); setRunning(true);
    } catch (error) { setPrecisionMessage(error); }
    finally { precisionGate.current = false; setPrecisionBusy(false); }
  };
  const stopPrecision = async () => {
    if (precisionGate.current || !precisionSession || !running) return;
    precisionGate.current = true;
    cancelAnimationFrame(precisionFrame.current);
    setPrecisionBusy(true);
    setRunning(false);
    const hit = Math.abs(precisionPosition.current - precisionTarget) <= 1.75;
    setPrecisionMessage(hit ? 'hit' : 'checking');
    const elapsedMs = precisionElapsedRef.current;
    try {
      acceptPrecision(await api(`/rewards/precision/${precisionSession}/stop`, { method: 'POST', body: JSON.stringify({ elapsedMs }) }));
    } catch (error) {
      if (!error.status || error.status >= 500 || error.code === 'GAME_FINISHED') {
        try {
          const restored = await api(`/rewards/precision/${precisionSession}`, { timeoutMs: 5000 });
          if (restored.result) { acceptPrecision(restored); return; }
        } catch { /* The original error explains why the result could not be confirmed. */ }
      }
      setPrecisionMessage(error);
    } finally { precisionGate.current = false; setPrecisionBusy(false); }
  };
  const answerQuiz = async (answer) => {
    if (quizBusy || quizResult || quizAnswerGate.current || !challenge?.questions?.[quizIndex]) return;
    quizAnswerGate.current = true; setQuizBusy(true);
    const question = challenge.questions[quizIndex];
    try {
      receiveQuiz(await api('/rewards/quiz/answer', { method: 'POST', body: JSON.stringify({ sessionId: challenge.sessionId, revision: challenge.revision, questionId: question.id, answer, language }) }));
    } catch (error) {
      try { receiveQuiz(await api(`/rewards/quiz?language=${language}&region=${region}`)); }
      catch { setQuizError(error); }
    } finally { quizAnswerGate.current = false; setQuizBusy(false); }
  };
  const playCell = async (index) => {
    if (board[index] || gameState.winner || botTurn || tttGate.current) return;
    tttGate.current = true; setTttBusy(true);
    let session = tttSession;
    try {
      if (!session) {
        const started = await api('/rewards/tictactoe/start', { method: 'POST', body: JSON.stringify({ region }) });
        session = { id: started.sessionId, revision: started.revision }; setTttSession(session);
      }
      const next = [...board]; next[index] = 'X'; setBoard(next);
      receiveGame(await api(`/rewards/tictactoe/${session.id}/moves`, { method: 'POST', body: JSON.stringify({ cell: index, revision: session.revision }) }));
    } catch (error) {
      // A lost response may still have committed the move. Read the server board before retrying.
      if (session) {
        try { receiveGame(await api(`/rewards/tictactoe/${session.id}`)); }
        catch { setBoard(board); setGameMessage(error); }
      } else setGameMessage(error);
    } finally { tttGate.current = false; setTttBusy(false); }
  };
  const reset = async () => {
    if (tttGate.current) return;
    tttGate.current = true; setTttBusy(true);
    try { receiveGame(await api('/rewards/tictactoe/start', { method: 'POST', body: JSON.stringify({ region }) })); }
    catch (error) { setGameMessage(error); }
    finally { tttGate.current = false; setTttBusy(false); }
  };

  if (!user) return (
    <div className="games-login shell"><span className="eyebrow">NaShary Play</span><h1>{t('gameTitle')}</h1><p>{t('loginRequired')}</p><Link className="primary-button" to="/auth" state={{ from: `/games/${game}` }}>{t('login')}</Link></div>
  );

  const currentQuestion = challenge?.questions?.[quizIndex];
  return (
    <div className={`games-page games-page--single games-page--${game} shell`}>
      <header className="page-heading">
        <Link className="game-back" to="/games">← NaShary Play</Link>
        <h1>{game === 'precision' ? c.precision : game === 'quiz' ? c.quiz : c.ttt}</h1>
        <p>{game === 'precision' ? c.precisionText : game === 'quiz' ? c.quizText : c.tttText}</p>
      </header>
      <div className="games-grid">
        {game === 'precision' && <section className="game-panel game-panel--precision">
          <div className="game-number">01</div><h2>{c.precision}</h2><p>{c.precisionText}</p>
          <div className="precision-track"><span className="precision-zone" style={{ left: `${precisionTarget - 1.75}%` }} /><i ref={precisionMarker} /></div>
          <button className="primary-button" type="button" disabled={precisionBusy} aria-busy={precisionBusy} onClick={running ? stopPrecision : startPrecision}>{precisionBusy ? c.checking : running ? c.stop : c.start}</button>
          {precisionMessage && <p className="game-status" role="status">{gameStatus(precisionMessage, c, game)}</p>}
          <Reward result={spinReward} c={c} />
        </section>}
        {game === 'quiz' && <section className="game-panel game-panel--quiz">
          <div className="game-number">02</div><h2>{c.quiz}</h2><p>{c.quizText}</p>
          {quizLoading && <div className="game-loading-state"><span className="assistant-typing"><i /><i /><i /></span><p>{c.loading}</p></div>}
          {!quizLoading && quizError && <div className="game-error-state"><p role="alert">{gameStatus(quizError, c, game)}</p><button className="quiet-button" type="button" onClick={() => { setQuizLoading(true); setQuizError(''); setQuizReload((value) => value + 1); }}>{c.retry}</button></div>}
          {currentQuestion && !quizResult && !quizError && <div className="quiz">
            <p className="sales-note">{language === 'uk' ? 'Нагорода для ринку' : language === 'en' ? 'Reward market' : 'Rynek nagrody'}: {challenge.region?.toUpperCase()}</p>
            <div className="quiz-progress"><span>{c.question} {quizIndex + 1} {c.of} {challenge.total}</span><i><b style={{ width: `${((quizIndex + 1) / challenge.total) * 100}%` }} /></i></div>
            <b>{currentQuestion.prompt}</b>
            {currentQuestion.options.map((option) => <button disabled={quizBusy} type="button" key={option.value} onClick={() => answerQuiz(option.value)}>{option.label}</button>)}
          </div>}
          {quizResult && <div className={`quiz-result ${quizResult.won ? 'is-win' : ''}`}><strong>{quizResult.used ? c.quizUsed : `${c.score}: ${quizResult.correct}/${quizResult.total}`}</strong>{!quizResult.used && <span>{quizResult.won ? c.won : `${c.required} ${c.tomorrow}`}</span>}</div>}
          {quizResult?.review?.length > 0 && <details className="quiz-review"><summary>{c.review}</summary><ol>{quizResult.review.map((item) => {
            const question = challenge.questions.find((entry) => entry.id === item.questionId);
            if (!question) return null;
            const label = (value) => question.options.find((option) => option.value === value)?.label || value;
            return <li key={item.questionId}><b>{question.prompt}</b><p>{c.yourAnswer}: {label(item.selectedValue)} {item.selectedValue === item.correctValue ? '✓' : ''}</p>{item.selectedValue !== item.correctValue && <p>{c.correctAnswer}: {label(item.correctValue)}</p>}</li>;
          })}</ol></details>}
          <Reward result={quizResult} c={c} />
        </section>}
        {game === 'tictactoe' && <section className="game-panel game-panel--ttt">
          <div className="game-number">03</div><h2>{c.ttt}</h2><p>{c.tttText}</p>
          <div className="ttt-meta"><span>{c.difficulty}</span><b>{gameState.winner ? c.boardFinished : botTurn ? c.botTurn : c.yourTurn}</b></div>
          <div className="ttt-board">
            {board.map((cell, index) => <button className={`${cell ? `is-${cell.toLowerCase()}` : ''} ${gameState.line.includes(index) ? 'is-winning' : ''}`} disabled={Boolean(cell) || Boolean(gameState.winner) || botTurn} type="button" key={index} onClick={() => playCell(index)} aria-label={`${c.cell} ${index + 1}: ${cell || c.emptyCell}`}>{cell}</button>)}
          </div>
          <div className="ttt-actions"><button className="quiet-button" type="button" disabled={tttBusy} onClick={reset}>{c.reset}</button><span role="status">{gameStatus(gameMessage, c, game)}</span></div>
          <Reward result={tttReward} c={c} />
        </section>}
      </div>
      <RewardRules />
    </div>
  );
}

export default function Games({ game }) {
  const { user, region } = useStore();
  return <GamesContent key={`${game}:${user?.id || 'guest'}:${region}`} game={game}/>;
}
