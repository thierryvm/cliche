//! The time of a video: the one of the watch, less the pauses.

use std::time::{Duration, Instant};

/// What to do with the picture just taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    Film,
    /// Paused: the picture is thrown away, and the time stands still.
    Hold,
    Stop,
}

pub struct Clock {
    started: Instant,
    held: Duration,
    since: Option<Instant>,
}

impl Clock {
    pub fn start(now: Instant) -> Self {
        Self {
            started: now,
            held: Duration::ZERO,
            since: None,
        }
    }

    pub fn elapsed(&self, now: Instant) -> Duration {
        self.since
            .unwrap_or(now)
            .saturating_duration_since(self.started)
            .saturating_sub(self.held)
    }

    pub fn hold(&mut self, now: Instant) {
        self.since.get_or_insert(now);
    }

    pub fn resume(&mut self, now: Instant) {
        if let Some(since) = self.since.take() {
            self.held += now.saturating_duration_since(since);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pause_takes_no_time_however_often_it_is_asked_for() {
        let start = Instant::now();
        let at = |seconds| start + Duration::from_secs(seconds);
        let mut clock = Clock::start(start);
        clock.resume(at(1));
        assert_eq!(clock.elapsed(at(2)).as_secs(), 2);
        clock.hold(at(2));
        clock.hold(at(5));
        assert_eq!(clock.elapsed(at(50)).as_secs(), 2, "it stands still");
        clock.resume(at(60));
        clock.resume(at(61));
        assert_eq!(clock.elapsed(at(63)).as_secs(), 5);
        clock.hold(at(63));
        clock.resume(at(70));
        assert_eq!(clock.elapsed(at(71)).as_secs(), 6, "two pauses add up");
    }
}
