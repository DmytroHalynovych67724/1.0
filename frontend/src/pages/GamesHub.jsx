import RewardRules from '../components/RewardRules';
import { Link } from 'react-router-dom';
import { useStore } from '../store';

const copy = {
  pl: {
    label: 'NaShary Play',
    title: 'Wybierz swoją próbę',
    lead: 'W każdej grze można zdobyć jedną nagrodę dziennie. W quizie masz jedną próbę.',
    precision: ['Strefa precyzji', 'Zatrzymaj wskaźnik w wąskiej strefie.'],
    quiz: ['Tech quiz', 'Osiem pytań z technologii — potrzebujesz 7 dobrych odpowiedzi.'],
    ttt: ['Kółko i krzyżyk', 'Wygraj ze sprytnym botem.'],
    enter: 'Wejdź do gry',
  },
  uk: {
    label: 'NaShary Play',
    title: 'Обери своє випробування',
    lead: 'У кожній грі можна отримати одну нагороду на день. У квізі є одна спроба.',
    precision: ['Зона точності', 'Зупини вказівник у вузькій зоні.'],
    quiz: ['Техноквіз', 'Вісім запитань про технології — потрібно 7 правильних відповідей.'],
    ttt: ['Хрестики-нулики', 'Переможи кмітливого бота.'],
    enter: 'Відкрити гру',
  },
  en: {
    label: 'NaShary Play',
    title: 'Choose your challenge',
    lead: 'You can earn one reward per game each day. The quiz allows one attempt.',
    precision: ['Precision zone', 'Stop the pointer inside a narrow zone.'],
    quiz: ['Tech quiz', 'Eight technology questions — you need 7 correct answers.'],
    ttt: ['Tic-tac-toe', 'Beat a clever bot.'],
    enter: 'Open game',
  },
};

export default function GamesHub() {
  const { language } = useStore();
  const c = copy[language] || copy.pl;
  const games = [
    [
      'precision',
      c.precision,
      <>
        <i />
        <i />
        <i />
      </>,
    ],
    [
      'quiz',
      c.quiz,
      <>
        <b>?</b>
        <span>A</span>
      </>,
    ],
    [
      'tictactoe',
      c.ttt,
      <>
        <b>×</b>
        <span>○</span>
        <b>×</b>
        <span>○</span>
      </>,
    ],
  ];
  return (
    <div className="games-hub shell">
      <header className="page-heading">
        <h1>{c.title}</h1>
        <p>{c.lead}</p>
      </header>
      <div className="game-choice-grid">
        {games.map(([slug, item, art]) => (
          <Link className={`game-choice game-choice--${slug}`} to={`/games/${slug}`} key={slug}>
            <div className="game-choice__art" aria-hidden="true">{art}</div>
            <div>
              <h2>{item[0]}</h2>
              <p>{item[1]}</p>
              <b>{c.enter} →</b>
            </div>
          </Link>
        ))}
      </div>
      <RewardRules />
    </div>
  );
}
