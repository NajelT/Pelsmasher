package com.pelsmasher.repository;

import com.pelsmasher.domain.ExerciseEntity;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExerciseRepository extends JpaRepository<ExerciseEntity, String> {

    Optional<ExerciseEntity> findByUserIdAndNormalizedNameAndArchivedFalse(String userId, String normalizedName);

    List<ExerciseEntity> findByUserIdAndArchivedFalseOrderByNormalizedNameAsc(String userId);

    List<ExerciseEntity> findByUserIdIsNull();

    /** [exerciseId, muscleGroupId] pairs: from the user's training options, archived ones too, and from logged sets. */
    @Query("""
        select item.exercise.id, option.muscleGroupId
        from TrainingOptionEntity option join option.exercises item
        where option.userId = :userId
        """)
    List<Object[]> findOptionMuscleGroups(@Param("userId") String userId);

    @Query("""
        select l.exerciseId, s.muscleGroupId
        from LoggedSetEntity l join l.workoutSession s
        where s.userId = :userId
        """)
    List<Object[]> findLoggedMuscleGroups(@Param("userId") String userId);
}
