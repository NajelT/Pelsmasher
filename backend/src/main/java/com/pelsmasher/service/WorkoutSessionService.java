package com.pelsmasher.service;

import com.pelsmasher.api.ApiDtos.CompleteWorkoutRequest;
import com.pelsmasher.api.ApiDtos.CompleteWorkoutResponse;
import com.pelsmasher.api.ApiDtos.ExerciseResultRequest;
import com.pelsmasher.api.ApiDtos.LoggedSetRequest;
import com.pelsmasher.api.ApiDtos.LoggedSetResponse;
import com.pelsmasher.api.ApiDtos.UpdateLoggedSetRequest;
import com.pelsmasher.api.ApiDtos.UpdateWorkoutSessionRequest;
import com.pelsmasher.api.ApiDtos.WorkoutAnalyticsExerciseResponse;
import com.pelsmasher.api.ApiDtos.WorkoutAnalyticsResponse;
import com.pelsmasher.api.ApiDtos.WorkoutSessionResponse;
import com.pelsmasher.api.ApiDtos.WorkoutSessionSummaryResponse;
import com.pelsmasher.domain.ExerciseEntity;
import com.pelsmasher.domain.LoggedSetEntity;
import com.pelsmasher.domain.TrainingOptionEntity;
import com.pelsmasher.domain.WorkoutSessionEntity;
import com.pelsmasher.repository.ExerciseRepository;
import com.pelsmasher.repository.LoggedSetRepository;
import com.pelsmasher.repository.TrainingOptionRepository;
import com.pelsmasher.repository.WorkoutSessionRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Set;
import java.util.List;
import java.util.stream.Collectors;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkoutSessionService {

    private static final Comparator<LoggedSetEntity> BY_STRENGTH =
        Comparator.comparing(LoggedSetEntity::getWeight).thenComparingInt(LoggedSetEntity::getReps);

    private final WorkoutSessionRepository workoutSessions;
    private final LoggedSetRepository loggedSets;
    private final TrainingOptionRepository trainingOptions;
    private final ExerciseRepository exercises;
    private final LocalUserService localUserService;

    public WorkoutSessionService(
        WorkoutSessionRepository workoutSessions,
        LoggedSetRepository loggedSets,
        TrainingOptionRepository trainingOptions,
        ExerciseRepository exercises,
        LocalUserService localUserService
    ) {
        this.workoutSessions = workoutSessions;
        this.loggedSets = loggedSets;
        this.trainingOptions = trainingOptions;
        this.exercises = exercises;
        this.localUserService = localUserService;
    }

    @Transactional
    public CompleteWorkoutResponse completeWorkout(CompleteWorkoutRequest request) {
        String userId = localUserService.ensureLocalUser().getId();
        TrainingOptionEntity trainingOption = trainingOptions.findById(request.workoutSetId())
            .filter(option -> userId.equals(option.getUserId()))
            .orElseThrow(() -> new NotFoundException("Training option not found: " + request.workoutSetId()));
        if (safeList(request.exerciseResults()).stream().allMatch(result -> safeList(result.sets()).isEmpty())) {
            throw new IllegalArgumentException("A workout without sets is not saved");
        }
        // The phone says which kind the workout was: the option may have changed while it waited to sync.
        boolean light = request.light() == null ? trainingOption.isLight() : request.light();
        Map<String, List<LoggedSetEntity>> previousSetsByExercise = loggedSets
            .findLatestPerExercise(userId, request.completedAt(), light)
            .stream()
            .collect(Collectors.groupingBy(LoggedSetEntity::getExerciseId));

        WorkoutSessionEntity session = new WorkoutSessionEntity(
            request.id(),
            userId,
            request.muscleGroupId(),
            trainingOption.getId(),
            request.workoutSetName(),
            request.startedAt(),
            request.completedAt(),
            request.durationSeconds(),
            request.totalSets()
        );
        session.setLight(light);

        for (ExerciseResultRequest exerciseResult : safeList(request.exerciseResults())) {
            int setNumber = 1;
            for (LoggedSetRequest set : safeList(exerciseResult.sets())) {
                String exerciseName = hasText(set.exerciseName())
                    ? set.exerciseName()
                    : exerciseResult.exerciseName();
                ExerciseEntity exercise = resolveExercise(userId, set.exerciseId(), exerciseName);

                session.addLoggedSet(new LoggedSetEntity(
                    set.id(),
                    session,
                    exercise.getId(),
                    exerciseName,
                    setNumber,
                    set.weight(),
                    set.reps(),
                    set.performedAt(),
                    !Boolean.FALSE.equals(set.working())
                ));
                setNumber++;
            }
        }

        WorkoutSessionEntity savedSession = workoutSessions.save(session);
        WorkoutSessionResponse sessionResponse = toResponse(savedSession);

        return new CompleteWorkoutResponse(
            sessionResponse,
            buildAnalytics(savedSession, trainingOption, previousSetsByExercise)
        );
    }

    /** The listed sets take the new values; the ones left out are removed. */
    @Transactional
    public WorkoutSessionResponse updateSession(String id, UpdateWorkoutSessionRequest request) {
        WorkoutSessionEntity session = ownSession(id);
        Map<String, UpdateLoggedSetRequest> changes = request.sets()
            .stream()
            .collect(Collectors.toMap(UpdateLoggedSetRequest::id, set -> set));
        Set<String> knownIds = session.getLoggedSets()
            .stream()
            .map(LoggedSetEntity::getId)
            .collect(Collectors.toSet());
        if (!knownIds.containsAll(changes.keySet())) {
            throw new NotFoundException("Set not found in workout: " + id);
        }

        session.getLoggedSets().removeIf(set -> !changes.containsKey(set.getId()));
        Map<String, Integer> setNumbers = new HashMap<>();
        session.getLoggedSets()
            .stream()
            .sorted(Comparator.comparing(LoggedSetEntity::getSetNumber))
            .forEach(set -> {
                UpdateLoggedSetRequest change = changes.get(set.getId());
                int setNumber = setNumbers.merge(set.getExerciseId(), 1, Integer::sum);
                set.update(setNumber, change.weight(), change.reps(), change.working());
            });
        session.setTotalSets(session.getLoggedSets().size());

        return toResponse(session);
    }

    @Transactional
    public void deleteSession(String id) {
        workoutSessions.delete(ownSession(id));
    }

    private WorkoutSessionEntity ownSession(String id) {
        String userId = localUserService.ensureLocalUser().getId();

        return workoutSessions.findById(id)
            .filter(session -> userId.equals(session.getUserId()))
            .orElseThrow(() -> new NotFoundException("Workout not found: " + id));
    }

    @Transactional(readOnly = true)
    public List<WorkoutSessionResponse> listTrainingOptionHistory(String trainingOptionId) {
        String userId = localUserService.ensureLocalUser().getId();

        return workoutSessions.findTop20ByUserIdAndTrainingOptionIdOrderByCompletedAtDesc(userId, trainingOptionId)
            .stream()
            .map(this::toResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public List<WorkoutSessionSummaryResponse> listSessionsSince(Instant since) {
        String userId = localUserService.ensureLocalUser().getId();

        return workoutSessions.findByUserIdAndCompletedAtAfterOrderByCompletedAtDesc(userId, since)
            .stream()
            .map(this::toSummaryResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public List<LoggedSetResponse> listExerciseHistory(String exerciseId) {
        String userId = localUserService.ensureLocalUser().getId();

        exercises.findById(exerciseId)
            .filter(exercise -> userId.equals(exercise.getUserId()))
            .orElseThrow(() -> new NotFoundException("Exercise not found: " + exerciseId));

        return loggedSets.findTop20ByExerciseIdOrderByPerformedAtDesc(exerciseId)
            .stream()
            .map(WorkoutSessionService::toLoggedSetResponse)
            .toList();
    }

    private WorkoutSessionResponse toResponse(WorkoutSessionEntity session) {
        List<LoggedSetResponse> setResponses = session.getLoggedSets()
            .stream()
            .sorted(Comparator.comparing(LoggedSetEntity::getPerformedAt))
            .map(WorkoutSessionService::toLoggedSetResponse)
            .toList();

        return new WorkoutSessionResponse(
            session.getId(),
            session.getMuscleGroupId(),
            session.getTrainingOptionId(),
            session.getTrainingOptionName(),
            session.getStartedAt(),
            session.getCompletedAt(),
            session.getDurationSeconds(),
            session.getTotalSets(),
            sessionVolume(session),
            setResponses,
            session.isLight()
        );
    }

    private WorkoutSessionSummaryResponse toSummaryResponse(WorkoutSessionEntity session) {
        return new WorkoutSessionSummaryResponse(
            session.getId(),
            session.getTrainingOptionId(),
            session.getTrainingOptionName(),
            session.getMuscleGroupId(),
            session.getMuscleGroup() == null ? "" : session.getMuscleGroup().getName(),
            session.getCompletedAt(),
            session.getTotalSets(),
            sessionVolume(session),
            workingSets(session.getLoggedSets())
        );
    }

    private WorkoutAnalyticsResponse buildAnalytics(
        WorkoutSessionEntity currentSession,
        TrainingOptionEntity trainingOption,
        Map<String, List<LoggedSetEntity>> previousSetsByExercise
    ) {
        List<LoggedSetEntity> allPreviousSets = trainingOption.getExercises()
            .stream()
            .map(optionExercise -> optionExercise.getExercise().getId())
            .distinct()
            .flatMap(exerciseId -> previousSetsByExercise.getOrDefault(exerciseId, List.of()).stream())
            .toList();
        BigDecimal currentVolume = sessionVolume(currentSession);
        BigDecimal previousVolume = setVolume(allPreviousSets);
        BigDecimal diff = currentVolume.subtract(previousVolume);
        List<WorkoutAnalyticsExerciseResponse> exercises = trainingOption.getExercises()
            .stream()
            .map(optionExercise -> {
                String exerciseId = optionExercise.getExercise().getId();
                String exerciseName = optionExercise.getExercise().getName();
                List<LoggedSetEntity> currentSets = exerciseSets(currentSession, exerciseId, exerciseName);
                List<LoggedSetEntity> previousSets =
                    previousSetsByExercise.getOrDefault(exerciseId, List.of());
                BigDecimal currentExerciseVolume = setVolume(currentSets);
                BigDecimal previousExerciseVolume = setVolume(previousSets);

                return new WorkoutAnalyticsExerciseResponse(
                    exerciseName,
                    currentSets.size(),
                    previousSets.size(),
                    currentExerciseVolume,
                    previousExerciseVolume,
                    currentExerciseVolume.subtract(previousExerciseVolume),
                    bestWeight(currentSets),
                    bestWeight(previousSets),
                    workingSets(currentSets),
                    workingSets(previousSets),
                    strengthGrew(currentSets, previousSets)
                );
            })
            .toList();

        return new WorkoutAnalyticsResponse(
            currentSession.getTrainingOptionName(),
            currentSession.getCompletedAt(),
            currentSession.getDurationSeconds(),
            currentSession.getTotalSets(),
            allPreviousSets.size(),
            currentVolume,
            previousVolume,
            diff,
            buildVerdict(!allPreviousSets.isEmpty(), diff, exercises),
            exercises,
            workingSets(currentSession.getLoggedSets()),
            workingSets(allPreviousSets)
        );
    }

    private static int workingSets(List<LoggedSetEntity> sets) {
        return (int) sets.stream().filter(LoggedSetEntity::isWorking).count();
    }

    /** More weight on the best working set, or the same weight for more reps. Warm-ups never count. */
    private static boolean strengthGrew(List<LoggedSetEntity> current, List<LoggedSetEntity> previous) {
        Optional<LoggedSetEntity> best = bestWorkingSet(current);
        Optional<LoggedSetEntity> previousBest = bestWorkingSet(previous);

        return best.isPresent() && previousBest.isPresent()
            && BY_STRENGTH.compare(best.get(), previousBest.get()) > 0;
    }

    private static Optional<LoggedSetEntity> bestWorkingSet(List<LoggedSetEntity> sets) {
        return sets.stream().filter(LoggedSetEntity::isWorking).max(BY_STRENGTH);
    }

    private static String buildVerdict(
        boolean hasPrevious,
        BigDecimal diff,
        List<WorkoutAnalyticsExerciseResponse> exercises
    ) {
        if (!hasPrevious) {
            return "First saved workout for this option. This is now your baseline.";
        }

        int improvedCount = (int) exercises.stream()
            .filter(exercise -> exercise.diff().compareTo(BigDecimal.ZERO) > 0)
            .count();
        int worsenedCount = (int) exercises.stream()
            .filter(exercise -> exercise.diff().compareTo(BigDecimal.ZERO) < 0)
            .count();

        if (diff.compareTo(BigDecimal.ZERO) > 0) {
            return "Overall volume improved by " + formatVolume(diff) + ". " + improvedCount
                + " exercise" + (improvedCount == 1 ? "" : "s") + " up.";
        }
        if (diff.compareTo(BigDecimal.ZERO) < 0) {
            return "Overall volume dropped by " + formatVolume(diff.abs()) + ". " + worsenedCount
                + " exercise" + (worsenedCount == 1 ? "" : "s") + " down.";
        }

        return "Overall volume matched the previous workout.";
    }

    private static BigDecimal sessionVolume(WorkoutSessionEntity session) {
        return setVolume(session.getLoggedSets());
    }

    private static BigDecimal setVolume(List<LoggedSetEntity> sets) {
        return sets.stream()
            .map(WorkoutSessionService::setVolume)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal setVolume(LoggedSetEntity set) {
        return set.getWeight().multiply(BigDecimal.valueOf(set.getReps()));
    }

    private static BigDecimal bestWeight(List<LoggedSetEntity> sets) {
        return sets.stream()
            .map(LoggedSetEntity::getWeight)
            .max(BigDecimal::compareTo)
            .orElse(BigDecimal.ZERO);
    }

    private static List<LoggedSetEntity> exerciseSets(
        WorkoutSessionEntity session,
        String exerciseId,
        String exerciseName
    ) {
        return session.getLoggedSets()
            .stream()
            .filter(set ->
                exerciseId.equals(set.getExerciseId()) ||
                    Objects.equals(normalize(set.getExerciseName()), normalize(exerciseName))
            )
            .sorted(Comparator.comparing(LoggedSetEntity::getSetNumber))
            .toList();
    }

    private static String formatVolume(BigDecimal value) {
        return formatMetric(value) + " kg";
    }

    private static String formatMetric(BigDecimal value) {
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.scale() <= 0 ? stripped.toPlainString() : stripped.toPlainString();
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase().replaceAll("\\s+", " ");
    }

    static LoggedSetResponse toLoggedSetResponse(LoggedSetEntity set) {
        return new LoggedSetResponse(
            set.getId(),
            set.getExerciseId(),
            set.getExerciseName(),
            set.getSetNumber(),
            set.getWeight(),
            set.getReps(),
            setVolume(set),
            set.getPerformedAt(),
            set.isWorking()
        );
    }

    private static <T> List<T> safeList(List<T> values) {
        return values == null ? List.of() : values;
    }

    private ExerciseEntity resolveExercise(String userId, String exerciseId, String exerciseName) {
        return exercises.findById(exerciseId)
            .filter(exercise -> userId.equals(exercise.getUserId()))
            .orElseGet(() -> resolveExerciseByName(userId, exerciseName));
    }

    private ExerciseEntity resolveExerciseByName(String userId, String exerciseName) {
        String normalizedName = ExerciseEntity.normalize(exerciseName);

        return exercises.findByUserIdAndNormalizedNameAndArchivedFalse(userId, normalizedName)
            .orElseGet(() -> exercises.save(new ExerciseEntity(userId, exerciseName)));
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
