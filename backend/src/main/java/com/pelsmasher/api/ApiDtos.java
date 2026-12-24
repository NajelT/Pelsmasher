package com.pelsmasher.api;

import com.pelsmasher.domain.MuscleKey;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class ApiDtos {

    private ApiDtos() {
    }

    public record HealthResponse(String status) {
    }

    public record RegisterRequest(
        String username,
        @NotBlank String email,
        @NotBlank String password,
        @NotBlank String repeatPassword
    ) {
    }

    public record LoginRequest(
        @NotBlank String email,
        @NotBlank String password
    ) {
    }

    public record AuthUserResponse(
        String id,
        String email,
        String username
    ) {
    }

    public record AuthResponse(
        String token,
        AuthUserResponse user
    ) {
    }

    public record MuscleGroupResponse(
        String id,
        String name,
        MuscleKey muscleKey,
        String imageSrc,
        boolean preset
    ) {
    }

    public record CreateMuscleGroupRequest(
        @NotBlank String name,
        MuscleKey muscleKey,
        String imageSrc
    ) {
    }

    public record UpdateMuscleGroupRequest(
        String name,
        MuscleKey muscleKey,
        String imageSrc
    ) {
    }

    public record ExerciseResponse(
        String id,
        String name,
        Integer supersetGroup,
        LastPerformanceResponse lastHeavy,
        LastPerformanceResponse lastLight,
        List<String> muscleGroupIds,
        BigDecimal weightStep
    ) {
        public ExerciseResponse(String id, String name, Integer supersetGroup) {
            this(id, name, supersetGroup, null, null, List.of(), null);
        }
    }

    /** The sets from the latest workout that included the exercise, whichever training option it was. */
    public record LastPerformanceResponse(
        String workoutSetName,
        Instant completedAt,
        List<LoggedSetResponse> sets
    ) {
    }

    public record TrainingOptionResponse(
        String id,
        String muscleGroupId,
        String name,
        List<ExerciseResponse> exercises,
        boolean defaultOption,
        int completedSessions,
        boolean light
    ) {
    }

    public record ExerciseInput(
        @NotBlank String name,
        Integer supersetGroup
    ) {
    }

    public record UpdateExerciseRequest(
        @NotNull @DecimalMin("0.5") @DecimalMax("25") BigDecimal weightStep
    ) {
    }

    public record CreateExerciseRequest(
        @NotBlank String name
    ) {
    }

    public record CreateTrainingOptionRequest(
        @NotBlank String muscleGroupId,
        @NotBlank String name,
        @Valid @NotEmpty List<ExerciseInput> exercises,
        Boolean light
    ) {
    }

    public record UpdateTrainingOptionRequest(
        String name,
        @Valid List<ExerciseInput> exercises,
        Boolean light
    ) {
    }

    public record LoggedSetRequest(
        String id,
        @NotBlank String exerciseId,
        String exerciseName,
        @NotNull @PositiveOrZero BigDecimal weight,
        @PositiveOrZero int reps,
        @NotNull Instant performedAt,
        // Absent means a working set; only warm-ups are sent as false.
        Boolean working
    ) {
    }

    public record ExerciseResultRequest(
        @NotBlank String exerciseId,
        @NotBlank String exerciseName,
        @Valid List<LoggedSetRequest> sets
    ) {
    }

    public record CompleteWorkoutRequest(
        String id,
        @NotBlank String muscleGroupId,
        @NotBlank String workoutSetId,
        @NotBlank String workoutSetName,
        @NotNull Instant startedAt,
        @NotNull Instant completedAt,
        @PositiveOrZero int durationSeconds,
        @PositiveOrZero int totalSets,
        @Valid List<ExerciseResultRequest> exerciseResults,
        Boolean light
    ) {
    }

    public record UpdateLoggedSetRequest(
        @NotBlank String id,
        @NotNull @PositiveOrZero @Digits(integer = 4, fraction = 2) BigDecimal weight,
        @PositiveOrZero int reps,
        boolean working
    ) {
    }

    public record UpdateWorkoutSessionRequest(
        @NotEmpty List<@Valid UpdateLoggedSetRequest> sets
    ) {
    }

    public record LoggedSetResponse(
        String id,
        String exerciseId,
        String exerciseName,
        int setNumber,
        BigDecimal weight,
        int reps,
        BigDecimal volume,
        Instant performedAt,
        boolean working
    ) {
    }

    public record WorkoutSessionResponse(
        String id,
        String muscleGroupId,
        String workoutSetId,
        String workoutSetName,
        Instant startedAt,
        Instant completedAt,
        int durationSeconds,
        int totalSets,
        BigDecimal totalVolume,
        List<LoggedSetResponse> sets,
        boolean light
    ) {
    }

    public record WorkoutAnalyticsExerciseResponse(
        String name,
        int currentSets,
        int previousSets,
        BigDecimal currentVolume,
        BigDecimal previousVolume,
        BigDecimal diff,
        BigDecimal currentBestWeight,
        BigDecimal previousBestWeight,
        int currentWorkingSets,
        int previousWorkingSets,
        boolean strengthGrew
    ) {
    }

    public record WorkoutAnalyticsResponse(
        String workoutSetName,
        Instant completedAt,
        int durationSeconds,
        int currentSets,
        int previousSets,
        BigDecimal currentVolume,
        BigDecimal previousVolume,
        BigDecimal diff,
        String verdict,
        List<WorkoutAnalyticsExerciseResponse> exercises,
        int currentWorkingSets,
        int previousWorkingSets
    ) {
    }

    public record CompleteWorkoutResponse(
        WorkoutSessionResponse session,
        WorkoutAnalyticsResponse analytics
    ) {
    }

    public record WorkoutSessionSummaryResponse(
        String id,
        String workoutSetId,
        String workoutSetName,
        String muscleGroupId,
        String muscleGroupName,
        Instant completedAt,
        int totalSets,
        BigDecimal totalVolume,
        int workingSets
    ) {
    }
}
