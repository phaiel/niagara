/**
 * The latest answers to slow questions, by key. Each new answer is worked out from the one before it. A failure is
 * forgotten, so asking again tries again.
 */
export function recentAnswers<T>(kept: number) {
  const answers = new Map<string, Promise<T>>();
  return (key: string, next: (before: Promise<T> | undefined) => Promise<T>): Promise<T> => {
    const answer = next(answers.get(key));
    answers.delete(key);
    answers.set(key, answer);
    const oldest = answers.keys().next().value;
    if (answers.size > kept && oldest !== undefined) answers.delete(oldest);
    answer.catch(() => {
      if (answers.get(key) === answer) answers.delete(key);
    });
    return answer;
  };
}
