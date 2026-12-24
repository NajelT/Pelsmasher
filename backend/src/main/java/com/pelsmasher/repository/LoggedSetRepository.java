package com.pelsmasher.repository;

import com.pelsmasher.domain.LoggedSetEntity;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LoggedSetRepository extends JpaRepository<LoggedSetEntity, String> {

    List<LoggedSetEntity> findTop20ByExerciseIdOrderByPerformedAtDesc(String exerciseId);

    /** For every exercise of the user, its sets from the latest heavy or light session before the cutoff. */
    @Query("""
        select l from LoggedSetEntity l join fetch l.workoutSession s
        where s.userId = :userId and s.light = :light and s.completedAt = (
            select max(s2.completedAt) from LoggedSetEntity l2 join l2.workoutSession s2
            where l2.exerciseId = l.exerciseId and s2.userId = :userId and s2.light = :light
                and s2.completedAt < :before
        )
        order by l.setNumber
        """)
    List<LoggedSetEntity> findLatestPerExercise(
        @Param("userId") String userId,
        @Param("before") Instant before,
        @Param("light") boolean light
    );
}
