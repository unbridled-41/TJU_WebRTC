type Props = {
  events: string[];
};

export function EventLog({ events }: Props) {
  return (
    <section className="event-log">
      <div className="panel-heading">事件日志</div>
      <div className="event-list">
        {events.length === 0 ? <span className="muted">暂无事件</span> : events.map((event, index) => <p key={`${event}-${index}`}>{event}</p>)}
      </div>
    </section>
  );
}

