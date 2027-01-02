'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { learnModulesV01, parseLearnProgressV01 } from '@/lib/learn/v0-1';
import { learnModulesV02, parseLearnProgressV02 } from '@/lib/learn/v0-2';
import { learnModulesV03, parseLearnProgressV03 } from '@/lib/learn/v0-3';
import { learnModulesV04, parseLearnProgressV04 } from '@/lib/learn/v0-4';
import styles from './learn-v8.module.css';

const courses = [
    { track: 'v0.1', title: 'Valuation foundations', lessons: learnModulesV01, parse: parseLearnProgressV01 },
    { track: 'v0.2', title: 'Business foundations', lessons: learnModulesV02, parse: parseLearnProgressV02 },
    { track: 'v0.3', title: 'Investment analysis', lessons: learnModulesV03, parse: parseLearnProgressV03 },
    { track: 'v0.4', title: 'Trading process', lessons: learnModulesV04, parse: parseLearnProgressV04 },
] as const;

type CourseTrack = typeof courses[number]['track'];
const lastCourseKey = 'signal-learn-last-course';

export function rememberV10Course(track: string) {
    if (!courses.some(course => course.track === track)) return;
    try { window.localStorage.setItem(lastCourseKey, track); } catch { /* Optional resume preference. */ }
}

function loadProgress() {
    let lastCourse: string | null = null;
    const completed = new Map<CourseTrack, readonly string[]>();
    try { lastCourse = window.localStorage.getItem(lastCourseKey); } catch { /* Storage can be unavailable. */ }
    for (const { track, parse } of courses) {
        try {
            const raw = window.localStorage.getItem(`signal-learn-${track}-progress`);
            completed.set(track, parse(raw ? JSON.parse(raw) : null).completedModules);
        } catch { /* Keep other tracks available if one saved entry is unreadable. */ }
    }
    return { lastCourse, completed };
}

export function V10CourseOverview({ href }: { href: (params: Record<string, string>) => string }) {
    const [progress, setProgress] = useState<ReturnType<typeof loadProgress> | null>(null);
    useEffect(() => {
        const update = () => setProgress(loadProgress());
        const timer = window.setTimeout(update, 0);
        window.addEventListener('storage', update);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', update);
        };
    }, []);

    const tracks = courses.map(course => {
        const completed = progress?.completed.get(course.track) ?? [];
        const next = course.lessons.find(lesson => !completed.includes(lesson.id));
        return { ...course, completed, next, lesson: next ?? course.lessons[0] };
    });
    const resume = tracks.find(course => course.track === progress?.lastCourse && course.next)
        ?? tracks.find(course => course.next && course.completed.length)
        ?? tracks.find(course => course.next) ?? tracks[0];
    const firstVisit = !tracks.some(course => course.completed.length || course.track === progress?.lastCourse);

    return <section className={styles.courseOverview} aria-labelledby="courses-title">
        <div className={styles.courseResume}>
            <h1 id="courses-title">{firstVisit ? 'Start learning' : resume.next ? 'Continue learning' : 'Review your lessons'}</h1>
            <p>{resume.title} · {resume.lesson.title}</p>
            <Link href={href({ track: resume.track, lesson: resume.lesson.id })} prefetch={false}>
                {firstVisit ? 'Start first lesson' : resume.next ? 'Open next lesson' : 'Review lesson'}
            </Link>
        </div>
        <h2>Course progress</h2>
        <div className={styles.courseTracks}>
            {tracks.map(course => <article key={course.track}>
                <h3>{course.title}</h3>
                <progress value={course.completed.length} max={course.lessons.length} aria-label={`${course.title} progress`} />
                <p>{course.completed.length} of {course.lessons.length} lessons complete</p>
                <Link href={href({ track: course.track, lesson: course.lesson.id })} prefetch={false}>
                    {course.next ? course.lesson.title : 'Review lessons'} <span aria-hidden="true">→</span>
                </Link>
            </article>)}
        </div>
        <nav className={styles.courseShortcuts} aria-label="Learning tools">
            <Link href={href({ concept: 'put-call' })} prefetch={false}>Market metrics</Link>
            <Link href={href({ track: 'v0.4', exercise: 'practice' })} prefetch={false}>Practice a trade</Link>
        </nav>
    </section>;
}
