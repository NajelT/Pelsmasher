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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class WorkoutSessionEditTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void workoutWithoutSetsIsRejected() throws Exception {
        String token = register();

        postWorkout(token, "empty-" + UUID.randomUUID(), List.of()).andExpect(status().isBadRequest());

        send(get("/api/workout-sessions?since=2026-01-01T00:00:00Z"), token, null)
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void updateChangesAndRemovesSetsAndDeleteRemovesWorkout() throws Exception {
        String token = register();
        String id = "edit-" + UUID.randomUUID();
        String first = id + "-1";
        String second = id + "-2";
        postWorkout(token, id, List.of(set(first), set(second))).andExpect(status().isCreated());

        send(patch("/api/workout-sessions/" + id), token, Map.of("sets", List.of(
            Map.of("id", second, "weight", 82.5, "reps", 6, "working", true))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalSets").value(1))
            .andExpect(jsonPath("$.totalVolume").value(495.0))
            .andExpect(jsonPath("$.sets[0].setNumber").value(1));

        send(patch("/api/workout-sessions/" + id), token, Map.of("sets", List.of()))
            .andExpect(status().isBadRequest());

        String stranger = register();
        send(delete("/api/workout-sessions/" + id), stranger, null).andExpect(status().isNotFound());
        send(patch("/api/workout-sessions/" + id), stranger, Map.of("sets", List.of(
            Map.of("id", second, "weight", 1, "reps", 1, "working", true))))
            .andExpect(status().isNotFound());

        send(delete("/api/workout-sessions/" + id), token, null).andExpect(status().isNoContent());
        send(get("/api/workout-sessions?since=2026-01-01T00:00:00Z"), token, null)
            .andExpect(jsonPath("$.length()").value(0));
        send(get("/api/exercises"), token, null)
            .andExpect(jsonPath("$[?(@.lastHeavy != null)]").isEmpty());
    }

    private ResultActions postWorkout(String token, String id, List<Map<String, Object>> sets) throws Exception {
        String groupId = read(send(get("/api/muscle-groups"), token, null), "$[0].id");
        String options = send(get("/api/muscle-groups/" + groupId + "/training-options"), token, null)
            .andReturn().getResponse().getContentAsString();

        return send(post("/api/workout-sessions"), token, Map.of(
            "id", id,
            "muscleGroupId", groupId,
            "workoutSetId", JsonPath.<String>read(options, "$[0].id"),
            "workoutSetName", "Test",
            "startedAt", "2026-08-28T10:00:00Z",
            "completedAt", "2026-08-28T10:45:00Z",
            "durationSeconds", 2700,
            "totalSets", sets.size(),
            "exerciseResults", List.of(Map.of(
                "exerciseId", JsonPath.<String>read(options, "$[0].exercises[0].id"),
                "exerciseName", JsonPath.<String>read(options, "$[0].exercises[0].name"),
                "sets", sets))));
    }

    private static Map<String, Object> set(String id) {
        return Map.of("id", id, "exerciseId", "x", "weight", 80, "reps", 8, "performedAt", "2026-08-28T10:10:00Z");
    }

    private String register() throws Exception {
        String unique = UUID.randomUUID().toString();
        return read(mockMvc.perform(post("/api/auth/register")
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of(
                "username", "edit-" + unique,
                "email", unique + "@example.com",
                "password", "secret123",
                "repeatPassword", "secret123")))), "$.token");
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String token, Object body) throws Exception {
        request.header("Authorization", "Bearer " + token);
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }

    private static String read(ResultActions result, String path) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), path);
    }
}
