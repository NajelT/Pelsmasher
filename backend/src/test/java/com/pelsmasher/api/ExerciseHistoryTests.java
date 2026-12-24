package com.pelsmasher.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ExerciseHistoryTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void historyFollowsTheExerciseIntoAnotherTrainingOption() throws Exception {
        String token = register();
        String group = JsonPath.read(getJson(token, "/api/muscle-groups"), "$[0].id");
        String optionA = createOption(token, group, "Week A", "Paused Bench", "Never Done");
        String optionB = createOption(token, group, "Week B", "Paused Bench");
        String exercise = JsonPath.read(optionA, "$.exercises[0].id");

        complete(token, group, optionA, exercise, 70, "2026-01-01T10:00:00Z");
        complete(token, group, optionA, exercise, 80, "2026-01-08T10:00:00Z");

        String list = getJson(token, "/api/exercises");
        List<Double> weights = JsonPath.read(list, "$[?(@.name=='Paused Bench')].lastHeavy.sets[0].weight");
        List<String> sources = JsonPath.read(list, "$[?(@.name=='Paused Bench')].lastHeavy.workoutSetName");
        List<Object> neverDone = JsonPath.read(list, "$[?(@.name=='Never Done')].lastHeavy");
        assertThat(weights).containsExactly(80.0);
        assertThat(sources).containsExactly("Week A");
        assertThat(neverDone).containsExactly((Object) null);

        String result = complete(token, group, optionB, exercise, 85, "2026-01-15T10:00:00Z");
        assertThat(JsonPath.<Double>read(result, "$.analytics.exercises[0].previousBestWeight")).isEqualTo(80.0);
        assertThat(JsonPath.<Double>read(result, "$.analytics.diff")).isEqualTo(40.0);

        List<String> latest = JsonPath.read(
            getJson(token, "/api/exercises"), "$[?(@.name=='Paused Bench')].lastHeavy.workoutSetName");
        assertThat(latest).containsExactly("Week B");
    }

    @Test
    void anExerciseStaysWithItsMuscleGroupAfterLeavingTheOption() throws Exception {
        String token = register();
        String group = JsonPath.read(getJson(token, "/api/muscle-groups"), "$[0].id");
        String option = createOption(token, group, "Week A", "Paused Bench");
        String exercise = JsonPath.read(option, "$.exercises[0].id");
        complete(token, group, option, exercise, 70, "2026-01-01T10:00:00Z");

        mockMvc.perform(patch("/api/training-options/" + JsonPath.<String>read(option, "$.id"))
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("exercises", List.of(Map.of("name", "Cable Fly"))))))
            .andExpect(status().isOk());

        List<List<String>> groups = JsonPath.read(
            getJson(token, "/api/exercises"), "$[?(@.name=='Paused Bench')].muscleGroupIds");
        assertThat(groups).containsExactly(List.of(group));
    }

    @Test
    void heavyAndLightDaysAreComparedSeparately() throws Exception {
        String token = register();
        String group = JsonPath.read(getJson(token, "/api/muscle-groups"), "$[0].id");
        String heavy = createOption(token, group, "Heavy", "Paused Bench");
        String light = createOption(token, group, "Light", "Paused Bench");
        String lightId = JsonPath.read(light, "$.id");
        String exercise = JsonPath.read(heavy, "$.exercises[0].id");
        setLight(token, lightId, true);
        light = heavy.replace(JsonPath.<String>read(heavy, "$.id"), lightId);

        complete(token, group, heavy, exercise, 100, "2026-01-01T10:00:00Z");
        String firstLight = complete(token, group, light, exercise, 70, "2026-01-08T10:00:00Z");
        assertThat(JsonPath.<Integer>read(firstLight, "$.analytics.previousSets")).isZero();

        String list = getJson(token, "/api/exercises");
        assertThat(JsonPath.<List<Double>>read(list, "$[?(@.name=='Paused Bench')].lastHeavy.sets[0].weight"))
            .containsExactly(100.0);
        assertThat(JsonPath.<List<Double>>read(list, "$[?(@.name=='Paused Bench')].lastLight.sets[0].weight"))
            .containsExactly(70.0);

        String nextHeavy = complete(token, group, heavy, exercise, 105, "2026-01-15T10:00:00Z");
        assertThat(JsonPath.<Double>read(nextHeavy, "$.analytics.exercises[0].previousBestWeight")).isEqualTo(100.0);

        setLight(token, lightId, false);
        String history = getJson(token, "/api/training-options/" + lightId + "/history");
        assertThat(JsonPath.<Boolean>read(history, "$[0].light")).isTrue();
    }

    private void setLight(String token, String optionId, boolean light) throws Exception {
        mockMvc.perform(patch("/api/training-options/" + optionId)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("light", light))))
            .andExpect(status().isOk());
    }

    @Test
    void theWeightStepIsRememberedOnTheExercise() throws Exception {
        String token = register();
        String group = JsonPath.read(getJson(token, "/api/muscle-groups"), "$[0].id");
        String option = createOption(token, group, "Legs", "Leg Press");
        String exercise = JsonPath.read(option, "$.exercises[0].id");

        setStep(token, exercise, 25).andExpect(status().isNoContent());
        assertThat(JsonPath.<List<Double>>read(getJson(token, "/api/exercises"), "$[?(@.name=='Leg Press')].weightStep"))
            .containsExactly(25.0);

        setStep(token, exercise, 40).andExpect(status().isBadRequest());
        setStep(register(), exercise, 5).andExpect(status().isNotFound());
    }

    private ResultActions setStep(String token, String exerciseId, double step) throws Exception {
        return mockMvc.perform(patch("/api/exercises/" + exerciseId)
            .header("Authorization", "Bearer " + token)
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of("weightStep", step))));
    }

    @Test
    void anotherUsersExerciseHistoryIsNotReadable() throws Exception {
        String owner = register();
        String stranger = register();
        String exercise = JsonPath.read(getJson(owner, "/api/exercises"), "$[0].id");

        mockMvc.perform(get("/api/exercises/" + exercise + "/history").header("Authorization", "Bearer " + owner))
            .andExpect(status().isOk());
        mockMvc.perform(get("/api/exercises/" + exercise + "/history").header("Authorization", "Bearer " + stranger))
            .andExpect(status().isNotFound());
    }

    private String register() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        return JsonPath.read(postJson(null, "/api/auth/register", Map.of(
            "username", "u" + unique,
            "email", unique + "@example.test",
            "password", "test-password-1",
            "repeatPassword", "test-password-1"
        )), "$.token");
    }

    private String createOption(String token, String group, String name, String... exercises) throws Exception {
        return postJson(token, "/api/training-options", Map.of(
            "muscleGroupId", group,
            "name", name,
            "exercises", java.util.Arrays.stream(exercises).map(exercise -> Map.of("name", exercise)).toList()
        ));
    }

    private String complete(String token, String group, String option, String exercise, int weight, String at)
        throws Exception {
        String name = JsonPath.read(option, "$.name");
        return postJson(token, "/api/workout-sessions", Map.of(
            "muscleGroupId", group,
            "workoutSetId", JsonPath.<String>read(option, "$.id"),
            "workoutSetName", name,
            "startedAt", at,
            "completedAt", at,
            "durationSeconds", 60,
            "totalSets", 1,
            "exerciseResults", List.of(Map.of(
                "exerciseId", exercise,
                "exerciseName", "Paused Bench",
                "sets", List.of(Map.of("exerciseId", exercise, "weight", weight, "reps", 8, "performedAt", at))
            ))
        ));
    }

    private String getJson(String token, String path) throws Exception {
        return mockMvc.perform(get(path).header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
    }

    private String postJson(String token, String path, Object body) throws Exception {
        var request = post(path)
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body));
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        return mockMvc.perform(request)
            .andExpect(status().is2xxSuccessful())
            .andReturn().getResponse().getContentAsString();
    }
}
