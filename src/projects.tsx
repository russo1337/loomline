import { useMenu } from "./contextMenu";
import { Icon } from "./icons";
import { desktop, type Recent } from "./io";
import loomScene from "../assets/loom-scene.png";
import mark from "../assets/mark.svg";

type Props = {
  entries: Recent[];
  current: string;
  example: boolean;
  resume: () => void;
  open: () => void;
  create: () => void;
  choose: (key: string) => void;
  forget: (key: string) => void;
};
export function Projects({
  entries,
  current,
  example,
  resume,
  open,
  create,
  choose,
  forget,
}: Props) {
  const menu = useMenu();
  const libraryActions = () => [
    { label: "New project", run: create },
    { label: "Open file…", run: open },
  ];
  return (
    <section
      className="project-library"
      tabIndex={0}
      {...menu("Projects", libraryActions)}
    >
      <div className="library-cover">
        <div>
          <div className="eyebrow">Local workspace</div>
          <h1>Projects</h1>
          <div className="library-actions">
            <button onClick={create}>
              <Icon name="plus" />
              New project
            </button>
            <button onClick={open}>
              <Icon name="open" />
              Open file
            </button>
          </div>
        </div>
        <div className="hero-art">
          <img className="hero-scene" src={loomScene} alt="The great loom from the game Loom" />
          <div className="hero-lockup">
            <img src={mark} alt="" />
            <div className="wordmark">LOOM<span>LINE</span><small>WEAVING TIME</small></div>
          </div>
        </div>
      </div>
      <div className="library-content">
        <div className="shelf-title">
          <h2>Recent projects</h2>
          <span>Last opened</span>
        </div>
        {entries.length ? (
          <ul className="file-list">
            {entries.map((entry) => (
              <li
                key={entry.key}
                {...menu(entry.name, () => [
                  { label: "Open project", run: () => choose(entry.key) },
                  null,
                  {
                    label: "Remove from recents",
                    run: () => forget(entry.key),
                  },
                ])}
              >
                <button className="file-row" onClick={() => choose(entry.key)}>
                  <span className="file-symbol">
                    <Icon name="file" size={23} />
                  </span>
                  <span className="file-description">
                    <b>{entry.name}</b>
                    <small title={entry.location}>{entry.location}</small>
                  </span>
                  <time dateTime={new Date(entry.opened).toISOString()}>
                    {new Intl.DateTimeFormat(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(entry.opened)}
                  </time>
                </button>
                <button
                  className="forget"
                  title="Remove from recents"
                  aria-label={"Remove " + entry.name + " from recents"}
                  onClick={() => forget(entry.key)}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="library-empty">
            Projects you open or save will appear here.
          </p>
        )}
        {!desktop && entries.length > 0 && (
          <small>Recent projects open the copy stored in this browser.</small>
        )}
        <div
          className="continue-project"
          {...menu(current, () => [
            { label: "Resume project", run: resume },
            null,
            ...libraryActions(),
          ])}
        >
          <Icon name="schedule" />
          <div>
            <small>{example ? "Example project" : "Current project"}</small>
            <button onClick={resume}>
              {current} <Icon name="right" size={15} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
